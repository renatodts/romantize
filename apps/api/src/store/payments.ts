import type { Order, OrderStatus } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { paidEmail, receivedEmail, teamEmail } from "./emails.ts";
import { type GatewayPayment, needsNewKey, pixMinutes } from "./gateways.ts";
import { openOrder, orderLink, readOrder } from "./orders.ts";
import { queueEmail } from "./outbox.ts";
import { logged, ServiceError } from "./outside.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { heldUnits } from "./sale.ts";
import type { Store } from "./store.ts";

/** SQL: a payment by card whose charge had no answer, or that the gateway says it never saw. */
export const isLost = "(payments.method = 'card' AND payments.gateway_id IS NULL AND payments.problem IS NULL)";

/** The order for its page. While it waits, the gateway is asked again, so no notice is needed. */
export async function showOrder(store: Store, number: string, key: string): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  const { rows } = await store.database.query<{ id: string }>(
    `SELECT id FROM payments WHERE order_id = $1 AND (status = 'open' OR (status = 'creating' AND ${isLost}))`,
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
      `UPDATE payments SET status = 'closed'
       WHERE order_id = $1 AND status = 'creating' AND method = 'pix' AND provider <> $2`,
      [orderId, gateway.name],
    );
    const current = await queries.query<{ id: string; status: string; method: string; key: string }>(
      `SELECT id, status, method, idempotency_key AS key FROM payments
       WHERE order_id = $1 AND status IN ('creating', 'open')`,
      [orderId],
    );
    // It may still be approved, so nothing else can be paid meanwhile.
    if (current.rows[0]?.method === "card") throw new Refusal("card_checking");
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
  method: "pix" | "card";
  gateway_id: string | null;
  total_cents: number;
  /** When it was made, and whether that was long enough ago for the gateway to know of it. */
  created_at: Date;
  settled: boolean;
}

/** The gateway that made a payment. A missing credential is a silence: it says nothing about the money. */
async function gatewayOf(store: Store, provider: string) {
  if (provider === store.simulation.name) return store.simulation;
  const gateway = await store.gateway();
  if (gateway.name !== provider) throw new ServiceError(provider, 0, "no_credential");
  return gateway;
}

/**
 * Asks the gateway about a payment, and records what it says. Every way of learning that an order was
 * paid ends here. Answers null when it was asked less than `seconds` ago.
 */
export async function checkPayment(store: Store, paymentId: string, seconds = 0) {
  const { rows } = await store.database.query<PaymentRow>(
    `UPDATE payments SET checked_at = now() FROM orders
     WHERE payments.id = $1 AND orders.id = payments.order_id AND (payments.gateway_id IS NOT NULL OR ${isLost})
       AND payments.checked_at <= now() - $2 * interval '1 second'
     RETURNING payments.id, payments.order_id, payments.provider, payments.method, payments.gateway_id,
       orders.total_cents, payments.created_at, payments.created_at < now() - interval '5 minutes' AS settled`,
    [paymentId, seconds],
  );
  const payment = rows[0];
  if (!payment) return null;
  const answer = await askGateway(store, payment);
  // A charge without a trace may still show up for some minutes. The job goes on looking after that.
  if (!answer) return payment.gateway_id || payment.settled ? close(store, payment.id, null) : "open";
  return recordAnswer(store, payment, answer);
}

/** What the gateway says, or null when it does not know the payment. */
async function askGateway(store: Store, payment: PaymentRow) {
  const gateway = await gatewayOf(store, payment.provider);
  const gatewayId = payment.gateway_id ?? (await gateway.find(payment.id, payment.created_at));
  if (!gatewayId) return null;
  try {
    return await gateway.read(gatewayId);
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null;
    throw error;
  }
}

export type Charged = Pick<PaymentRow, "id" | "order_id" | "method" | "total_cents">;

/** Records what the gateway answered about a payment, and answers its state. */
export async function recordAnswer(store: Store, payment: Charged, answer: GatewayPayment) {
  const reference = payment.method === "card" ? payment.id : payment.order_id;
  if (answer.state === "paid" && (answer.reference !== reference || answer.cents !== payment.total_cents)) {
    console.error(`payment ${payment.id} is of another order or amount, so it is not accepted`);
    return close(store, payment.id, "another_order");
  }
  // One that was given up and is still in review stays lost, so that the job keeps looking for its end.
  await store.database.query(
    `UPDATE payments SET gateway_id = COALESCE(gateway_id, $2), checked_at = now(),
       status = CASE WHEN status = 'creating' THEN 'open' ELSE status END
     WHERE id = $1 AND NOT (status = 'closed' AND $3 = 'open')`,
    [payment.id, answer.id || null, answer.state],
  );
  if (answer.state === "paid") await markPaid(store, payment, answer.chargedCents);
  if (answer.state === "closed") return close(store, payment.id, payment.method === "card" ? answer.problem || "refused" : null);
  return answer.state;
}

async function close(store: Store, paymentId: string, problem: string | null) {
  await store.database.query(
    "UPDATE payments SET status = 'closed', problem = $2 WHERE id = $1 AND status IN ('creating', 'open')",
    [paymentId, problem],
  );
  return "closed" as const;
}

async function markPaid(store: Store, payment: Charged, chargedCents: number) {
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; test: boolean }>(
      "SELECT status, test FROM orders WHERE id = $1 FOR UPDATE",
      [payment.order_id],
    );
    await queries.query("UPDATE payments SET status = 'paid', charged_cents = $2 WHERE id = $1", [
      payment.id,
      chargedCents,
    ]);
    const before = rows[0];
    if (!before || before.status === "paid") return;
    const short = await takeUnits(queries, payment.order_id, before.test);
    await queries.query("UPDATE orders SET status = 'paid', paid_at = now(), paid_by = $3, stock_short = $2 WHERE id = $1", [
      payment.order_id,
      short,
      payment.id,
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

/** Makes sure that a payment can no longer be made. A card is never called off: its answer is waited for. */
export async function endPayment(store: Store, paymentId: string) {
  let state = await checkPayment(store, paymentId);
  if (state !== "open") return state;
  const { rows } = await store.database.query<{ gateway_id: string; provider: string; method: string }>(
    "SELECT gateway_id, provider, method FROM payments WHERE id = $1",
    [paymentId],
  );
  if (!rows[0] || rows[0].method === "card") return state;
  // A refusal to cancel may mean that it was paid meanwhile, so what counts is the next answer.
  await (await gatewayOf(store, rows[0].provider)).cancel(rows[0].gateway_id).catch(logged);
  state = await checkPayment(store, paymentId);
  return state;
}
