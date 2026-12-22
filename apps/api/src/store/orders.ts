import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  type FieldProblem,
  formatCep,
  formatWhatsapp,
  type Order,
  type OrderAccess,
  type OrderStatus,
  type ShippingOption,
  type ShippingQuote,
} from "@romantize/core";
import { Fields, parseCep } from "../admin/fields.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { readCustomer } from "./customer.ts";
import { paidEmail, receivedEmail, teamEmail } from "./emails.ts";
import { needsNewKey, pixMinutes } from "./gateways.ts";
import { queueEmail } from "./outbox.ts";
import { ServiceError } from "./outside.ts";
import { heldUnits, isUuid, type Item, readItem, storeIsReady } from "./sale.ts";
import type { Store } from "./store.ts";

export type StoreProblem =
  | "not_for_sale"
  | "sold_out"
  | "no_shipping"
  | "price_changed"
  | "request_reused"
  | "not_found"
  | "not_awaiting"
  | "unavailable";

/** Why something was not done. Inside a transaction, it also undoes it. */
export class Refusal extends Error {
  readonly problem: StoreProblem | "invalid";
  readonly fields: Record<string, FieldProblem> | undefined;

  constructor(problem: StoreProblem | "invalid", fields?: Record<string, FieldProblem>) {
    super(problem);
    this.problem = problem;
    this.fields = fields;
  }
}

async function itemForSale(store: Store, queries: Queries, sizeId: unknown): Promise<Item> {
  const item = (await storeIsReady(queries)) ? await readItem(queries, sizeId, store.test) : null;
  if (!item || item.sale === "off") throw new Refusal("not_for_sale");
  if (item.sale === "sold_out") throw new Refusal("sold_out");
  return item;
}

export async function quote(store: Store, body: Record<string, unknown>): Promise<ShippingQuote> {
  const fields = new Fields();
  const cep = fields.parsed("cep", body.cep, parseCep);
  if (!cep) throw new Refusal("invalid", { cep: fields.problems.cep ?? "required" });
  const item = await itemForSale(store, store.database, body.sizeId);
  return { priceCents: item.priceCents, options: await shippingOptions(store, item, cep) };
}

async function shippingOptions(store: Store, item: Item, toCep: string): Promise<ShippingOption[]> {
  const { shipping, company } = await readSettings(store.database);
  const options = await store
    .quoteShipping({ ...item, fromCep: shipping.originCep.replace("-", ""), toCep, valueCents: item.priceCents, contact: company.email })
    .catch(unavailable);
  if (options.length === 0) throw new Refusal("no_shipping");
  const preparation = Number(shipping.preparationDays);
  return options
    .map((option) => ({ ...option, days: option.days + preparation }))
    .sort((a, b) => a.priceCents - b.priceCents || a.days - b.days);
}

/** For the log, what service failed. For the customer, only that something is out of reach. */
export function unavailable(error: unknown): never {
  if (!(error instanceof ServiceError)) throw error;
  console.error(error.message);
  throw new Refusal("unavailable");
}

/** Makes the order and holds its unit. Then asks for the Pix, which can also be asked for later. */
export async function createOrder(store: Store, body: Record<string, unknown>): Promise<OrderAccess> {
  const fields = new Fields();
  const customer = readCustomer(fields, body);
  const { requestKey, sizeId, shippingId } = body;
  const expected = (body.expected ?? {}) as { priceCents?: unknown; shippingCents?: unknown };
  if (!isUuid(requestKey)) fields.refuse("requestKey", "invalid");
  if (typeof shippingId !== "string" || !shippingId) fields.refuse("shippingId", "required");
  if (!fields.valid) throw new Refusal("invalid", fields.problems);

  const hash = createHash("sha256").update(JSON.stringify([customer, sizeId, shippingId])).digest("hex");
  const before = await findRequest(store.database, requestKey, hash);
  if (before) return before;

  const item = await itemForSale(store, store.database, sizeId);
  const option = (await shippingOptions(store, item, customer.cep)).find(({ id }) => id === shippingId);
  if (!option || item.priceCents !== expected.priceCents || option.priceCents !== expected.shippingCents) {
    throw new Refusal("price_changed");
  }

  const made = await store.database.transaction(async (queries) => {
    // Whoever wants this size waits here, so the units counted next are the ones left.
    await queries.query("SELECT 1 FROM product_sizes WHERE id = $1 FOR UPDATE", [item.sizeId]);
    const same = await findRequest(queries, requestKey, hash);
    if (same) return { access: same, id: null };
    const now = await itemForSale(store, queries, item.sizeId);
    if (now.priceCents !== item.priceCents) throw new Refusal("price_changed");

    const { rows } = await queries.query<{ id: string; number: number; key: string }>(
      `INSERT INTO orders (access_key, request_key, request_hash, test, name, email, whatsapp, cpf, cep, street,
         street_number, complement, district, city, state, items_cents, shipping_cents, total_cents,
         shipping_service, shipping_name, shipping_days, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21,
         now() + $22 * interval '1 minute')
       RETURNING id, number, access_key AS key`,
      [
        randomBytes(32).toString("base64url"),
        requestKey,
        hash,
        store.test,
        customer.name,
        customer.email,
        customer.whatsapp,
        customer.cpf,
        customer.cep,
        customer.street,
        customer.number,
        customer.complement,
        customer.district,
        customer.city,
        customer.state,
        now.priceCents,
        option.priceCents,
        now.priceCents + option.priceCents,
        option.id,
        option.name,
        option.days,
        pixMinutes,
      ],
    );
    const { id = "", number = 0, key = "" } = rows[0] ?? {};
    await queries.query(
      `INSERT INTO order_items (order_id, size_id, product_name, size_label, price_cents, quantity)
       VALUES ($1, $2, $3, $4, $5, 1)`,
      [id, now.sizeId, now.name, now.label, now.priceCents],
    );
    return { access: { number, key }, id };
  });

  if (made.id) {
    // The order exists either way, and its page offers to try again.
    await startPix(store, made.id).catch((error: unknown) => {
      if (!(error instanceof Refusal)) console.error("pix not started", error instanceof Error ? error.name : "");
    });
  }
  return made.access;
}

/** The order this request already made. Refuses a key that came with something else, or whose order is over. */
async function findRequest(queries: Queries, requestKey: unknown, hash: string): Promise<OrderAccess | null> {
  const { rows } = await queries.query<OrderAccess & { hash: string; status: OrderStatus }>(
    "SELECT number, access_key AS key, request_hash AS hash, status FROM orders WHERE request_key = $1",
    [requestKey],
  );
  const row = rows[0];
  if (!row) return null;
  if (row.hash !== hash || row.status === "expired") throw new Refusal("request_reused");
  return { number: row.number, key: row.key };
}

interface OrderRow {
  id: string;
  number: number;
  access_key: string;
  test: boolean;
  status: OrderStatus;
  name: string;
  email: string;
  whatsapp: string;
  cep: string;
  street: string;
  street_number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  items_cents: number;
  shipping_cents: number;
  total_cents: number;
  shipping_name: string;
  shipping_days: number;
}

/** The order as its page and its emails show it. */
async function readOrder(queries: Queries, id: string) {
  const { rows } = await queries.query<OrderRow>("SELECT * FROM orders WHERE id = $1", [id]);
  const row = rows[0];
  if (!row) throw new Error("the order does not exist");
  const items = await queries.query<Order["items"][number]>(
    `SELECT product_name AS name, size_label AS size, price_cents AS "priceCents", quantity
     FROM order_items WHERE order_id = $1 ORDER BY product_name, size_label`,
    [id],
  );
  const pix = await queries.query<{ code: string; url: string | null; secondsLeft: number }>(
    `SELECT qr_code AS code, ticket_url AS url,
       greatest(0, floor(extract(epoch FROM expires_at - now())))::integer AS "secondsLeft"
     FROM payments WHERE order_id = $1 AND status = 'open'`,
    [id],
  );
  const order: Order = {
    number: row.number,
    test: row.test,
    status: row.status,
    name: row.name,
    email: row.email,
    items: items.rows,
    itemsCents: row.items_cents,
    shippingCents: row.shipping_cents,
    totalCents: row.total_cents,
    shipping: { name: row.shipping_name, days: row.shipping_days },
    address: [
      [row.street, row.street_number, row.complement].filter(Boolean).join(", "),
      row.district,
      `${row.city}, ${row.state}`,
      `CEP ${formatCep(row.cep)}`,
    ],
    pix: row.status === "awaiting_payment" ? (pix.rows[0] ?? null) : null,
  };
  return { order, whatsapp: formatWhatsapp(row.whatsapp), key: row.access_key };
}

const orderLink = (store: Store, { number, key }: OrderAccess) => `${store.siteUrl}/pedidos/${number}#${key}`;

/** The id of the order, only for whoever has its key. */
async function openOrder(queries: Queries, number: string, key: string) {
  if (!/^\d{1,9}$/.test(number)) throw new Refusal("not_found");
  const { rows } = await queries.query<{ id: string; key: string }>(
    "SELECT id, access_key AS key FROM orders WHERE number = $1",
    [Number(number)],
  );
  const digest = (text: string) => createHash("sha256").update(text).digest();
  if (!rows[0] || !timingSafeEqual(digest(rows[0].key), digest(key))) throw new Refusal("not_found");
  return rows[0].id;
}

/** The order for its page. While it waits, the gateway is asked again, so no notice is needed. */
export async function showOrder(store: Store, number: string, key: string): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  const { rows } = await store.database.query<{ id: string }>(
    "SELECT id FROM payments WHERE order_id = $1 AND status = 'open'",
    [id],
  );
  if (rows[0]) await checkPayment(store, rows[0].id, 8).catch(logged);
  return (await readOrder(store.database, id)).order;
}

export async function restartPix(store: Store, number: string, key: string): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  await startPix(store, id);
  return (await readOrder(store.database, id)).order;
}

/** Asks the gateway for the Pix of a waiting order. Does nothing when there is one to pay. */
export async function startPix(store: Store, orderId: string) {
  const gateway = await store.gateway().catch(unavailable);
  const attempt = await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; over: boolean; total_cents: number }>(
      "SELECT status, expires_at <= now() AS over, total_cents FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const order = rows[0];
    if (order?.status !== "awaiting_payment" || order.over) throw new Refusal("not_awaiting");
    // What another gateway was asked for never showed a code, so it is left behind.
    await queries.query(
      "UPDATE payments SET status = 'closed' WHERE order_id = $1 AND status = 'creating' AND provider <> $2",
      [orderId, gateway.name],
    );
    const current = await queries.query<{ id: string; status: string; key: string }>(
      `SELECT id, status, idempotency_key AS key FROM payments
       WHERE order_id = $1 AND status IN ('creating', 'open')`,
      [orderId],
    );
    if (current.rows[0]?.status === "open") return null;
    if (current.rows[0]) return { ...current.rows[0], cents: order.total_cents };
    const created = await queries.query<{ id: string; key: string }>(
      "INSERT INTO payments (order_id, provider) VALUES ($1, $2) RETURNING id, idempotency_key AS key",
      [orderId, gateway.name],
    );
    return { id: created.rows[0]?.id ?? "", key: created.rows[0]?.key ?? "", cents: order.total_cents };
  });
  if (!attempt) return;

  const pix = await gateway
    .createPix({ reference: orderId, cents: attempt.cents, key: attempt.key })
    .catch(async (error: unknown) => {
      if (needsNewKey(error)) {
        await store.database.query(
          `UPDATE payments SET idempotency_key = gen_random_uuid()
           WHERE id = $1 AND status = 'creating' AND idempotency_key = $2`,
          [attempt.id, attempt.key],
        );
      }
      return unavailable(error);
    });

  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus }>(
      "SELECT status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const { rows: opened } = await queries.query(
      `UPDATE payments SET status = 'open', gateway_id = $2, qr_code = $3, ticket_url = $4, checked_at = now(),
         expires_at = now() + $5 * interval '1 minute'
       WHERE id = $1 AND status = 'creating' RETURNING id`,
      [attempt.id, pix.id, pix.code, pix.url, pixMinutes],
    );
    if (!opened[0] || rows[0]?.status !== "awaiting_payment") return;
    // The unit stays held for as long as the Pix can be paid.
    await queries.query("UPDATE orders SET expires_at = now() + $2 * interval '1 minute' WHERE id = $1", [
      orderId,
      pixMinutes,
    ]);
    const { order, key } = await readOrder(queries, orderId);
    const link = orderLink(store, { number: order.number, key });
    await queueEmail(queries, `order-received:${orderId}`, order.email, order.test, receivedEmail(order, link));
  });
}

interface PaymentRow {
  id: string;
  order_id: string;
  provider: string;
  gateway_id: string;
  total_cents: number;
}

/**
 * Asks the gateway about a payment, and records what it says. Every way of learning that an order was
 * paid ends here. Answers null when it was asked less than `seconds` ago.
 */
export async function checkPayment(store: Store, paymentId: string, seconds = 0) {
  const { rows } = await store.database.query<PaymentRow>(
    `UPDATE payments SET checked_at = now() FROM orders
     WHERE payments.id = $1 AND orders.id = payments.order_id AND payments.gateway_id IS NOT NULL
       AND payments.checked_at <= now() - $2 * interval '1 second'
     RETURNING payments.id, payments.order_id, payments.provider, payments.gateway_id, orders.total_cents`,
    [paymentId, seconds],
  );
  const payment = rows[0];
  if (!payment) return null;
  const state = await askGateway(store, payment);
  if (state === "paid") await markPaid(store, payment);
  if (state === "closed") {
    await store.database.query("UPDATE payments SET status = 'closed' WHERE id = $1 AND status = 'open'", [paymentId]);
  }
  return state;
}

async function askGateway(store: Store, payment: PaymentRow) {
  const gateway = await store.gateway();
  // Its credential was changed, so nobody can answer for it.
  if (gateway.name !== payment.provider) return "closed";
  try {
    const { state, reference, cents } = await gateway.read(payment.gateway_id);
    if (state !== "paid" || (reference === payment.order_id && cents === payment.total_cents)) return state;
    console.error(`payment ${payment.id} is of another order or amount, so it is not accepted`);
    return "closed";
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return "closed";
    throw error;
  }
}

async function markPaid(store: Store, payment: PaymentRow) {
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; test: boolean }>(
      "SELECT status, test FROM orders WHERE id = $1 FOR UPDATE",
      [payment.order_id],
    );
    await queries.query("UPDATE payments SET status = 'paid' WHERE id = $1", [payment.id]);
    const before = rows[0];
    if (!before || before.status === "paid") return;
    const short = await takeUnits(queries, payment.order_id, before.test);
    await queries.query("UPDATE orders SET status = 'paid', paid_at = now(), stock_short = $2 WHERE id = $1", [
      payment.order_id,
      short,
    ]);
    const { order, key, whatsapp } = await readOrder(queries, payment.order_id);
    const link = orderLink(store, { number: order.number, key });
    await queueEmail(queries, `order-paid:${payment.order_id}`, order.email, order.test, paidEmail(order, link));
    const { company } = await readSettings(queries);
    if (company.email) {
      const email = teamEmail(order, whatsapp, short);
      await queueEmail(queries, `order-paid-team:${payment.order_id}`, company.email, order.test, email);
    }
  });
}

/** Takes the units of a paid order from the stock, unless it is a test. Tells whether any was missing. */
async function takeUnits(queries: Queries, orderId: string, test: boolean) {
  const { rows } = await queries.query<{ size_id: string; quantity: number }>(
    "SELECT size_id, quantity FROM order_items WHERE order_id = $1 ORDER BY size_id",
    [orderId],
  );
  let short = false;
  for (const { size_id: sizeId, quantity } of rows) {
    await queries.query("SELECT 1 FROM product_sizes WHERE id = $1 FOR UPDATE", [sizeId]);
    const { rows: sizes } = await queries.query<{ stock: number; free: number }>(
      `SELECT stock, stock - ${heldUnits("$2", "$3")} AS free FROM product_sizes WHERE id = $1`,
      [sizeId, test, orderId],
    );
    const { stock = 0, free = 0 } = sizes[0] ?? {};
    if (free < quantity) short = true;
    const left = Math.max(0, stock - quantity);
    if (test || left === stock) continue;
    await queries.query("UPDATE product_sizes SET stock = $2 WHERE id = $1", [sizeId, left]);
    await queries.query(
      "INSERT INTO stock_movements (size_id, from_quantity, to_quantity, reason) VALUES ($1, $2, $3, 'sale')",
      [sizeId, stock, left],
    );
  }
  return short;
}

const logged = (error: unknown) => console.error(error instanceof Error ? error.message : "check failed");

/** Keeps a notice, and then asks the gateway about the payment it names. */
export async function receiveNotice(store: Store, gatewayId: string, requestId: string) {
  const provider = "mercado-pago";
  const key = createHash("sha256").update(JSON.stringify([provider, gatewayId, requestId])).digest("hex");
  await store.database.query(
    "INSERT INTO webhook_events (key, provider, gateway_id) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING",
    [key, provider, gatewayId],
  );
  await applyNotice(store, { key, provider, gateway_id: gatewayId }).catch(logged);
}

async function applyNotice(store: Store, event: { key: string; provider: string; gateway_id: string }) {
  const { rows } = await store.database.query<{ id: string }>(
    "SELECT id FROM payments WHERE provider = $1 AND gateway_id = $2",
    [event.provider, event.gateway_id],
  );
  if (rows[0]) await checkPayment(store, rows[0].id);
  await store.database.query("UPDATE webhook_events SET processed_at = now() WHERE key = $1", [event.key]);
}

/** What must happen without anyone asking: payments nobody told about, and orders whose time is over. */
export async function tendOrders(store: Store) {
  const { database } = store;
  const events = await database.query<{ key: string; provider: string; gateway_id: string }>(
    `SELECT key, provider, gateway_id FROM webhook_events
     WHERE processed_at IS NULL AND received_at > now() - interval '1 day' ORDER BY received_at LIMIT 50`,
  );
  for (const event of events.rows) await applyNotice(store, event).catch(logged);

  // Those of orders that were given up too: the gateway may have been silent about a payment that was made.
  const open = await database.query<{ id: string }>(
    `SELECT payments.id FROM payments JOIN orders ON orders.id = payments.order_id
     WHERE payments.status = 'open' AND payments.checked_at <= now() -
       CASE orders.status WHEN 'awaiting_payment' THEN interval '1 minute' ELSE interval '1 hour' END
     ORDER BY payments.checked_at LIMIT 50`,
  );
  for (const { id } of open.rows) await checkPayment(store, id, 60).catch(logged);

  const over = await database.query<{ id: string; payment: string | null; given_up: boolean }>(
    `SELECT orders.id, payments.id AS payment, orders.expires_at < now() - interval '1 day' AS given_up
     FROM orders LEFT JOIN payments ON payments.order_id = orders.id AND payments.status = 'open'
     WHERE orders.status = 'awaiting_payment' AND orders.expires_at <= now() ORDER BY orders.expires_at LIMIT 50`,
  );
  for (const { id, payment, given_up: givenUp } of over.rows) {
    const ended = !payment || (await endPayment(store, payment).catch(logged)) === true;
    if (!ended && !givenUp) continue;
    // Only an order still waiting: the payment may have arrived just now.
    await database.query(
      "UPDATE orders SET status = 'expired' WHERE id = $1 AND status = 'awaiting_payment' AND expires_at <= now()",
      [id],
    );
  }
}

/** True once the Pix can no longer be paid. */
async function endPayment(store: Store, paymentId: string) {
  let state = await checkPayment(store, paymentId);
  if (state === "open") {
    const { rows } = await store.database.query<{ gateway_id: string }>(
      "SELECT gateway_id FROM payments WHERE id = $1",
      [paymentId],
    );
    // A refusal to cancel may mean that it was paid meanwhile, so what counts is the next answer.
    await (await store.gateway()).cancel(rows[0]?.gateway_id ?? "").catch(logged);
    state = await checkPayment(store, paymentId);
  }
  return state === "closed";
}
