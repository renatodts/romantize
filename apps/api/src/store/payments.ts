import type { Kept, Order, OrderStatus } from "@romantize/core";
import type { Queries } from "../database.ts";
import { announce } from "./announce.ts";
import { type GatewayPayment, needsNewKey, type Payer, pixMinutes } from "./gateways.ts";
import { openOrder, readOrder } from "./orders.ts";
import { logged, ServiceError } from "./outside.ts";
import { dropLabel } from "./parcels.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { freeUnits } from "./sale.ts";
import { refuseOver, tieOrder } from "./sales.ts";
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
    const { rows } = await queries.query<Payer & { status: OrderStatus; over: boolean; total_cents: number; test: boolean }>(
      "SELECT status, expires_at <= now() AS over, total_cents, test, name, email, cpf FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const order = rows[0];
    if (order?.status !== "awaiting_payment" || order.over) throw new Refusal("not_awaiting");
    await refuseOver(queries, orderId);
    // Its money would go to, or come from, the wrong place.
    if (order.test !== store.test) throw new Refusal("unavailable");
    const payer = { name: order.name, email: order.email, cpf: order.cpf };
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
    if (current.rows[0]) return { ...current.rows[0], cents: order.total_cents, payer };
    const created = await queries.query<{ id: string; key: string }>(
      "INSERT INTO payments (order_id, provider) VALUES ($1, $2) RETURNING id, idempotency_key AS key",
      [orderId, gateway.name],
    );
    return { id: created.rows[0]?.id ?? "", key: created.rows[0]?.key ?? "", cents: order.total_cents, payer };
  });
  if (!attempt) return;

  const pix = await gateway
    .createPix({ reference: orderId, cents: attempt.cents, key: attempt.key, payer: attempt.payer })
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
    await (await announce(store, queries, orderId)).received();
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
export async function gatewayOf(store: Store, provider: string) {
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
  // One that nobody here asked for is left as it is, for a person to look at.
  if (answer.state === "partial") return (await markPartly(store, payment)) ? "partial" : close(store, payment.id, null);
  if (answer.state === "refunded") await markReturned(store, payment, answer.chargedCents);
  if (answer.state === "closed") return close(store, payment.id, payment.method === "card" ? answer.problem || "refused" : null);
  return answer.state;
}

async function close(store: Store, paymentId: string, problem: string | null) {
  await store.database.query(
    "UPDATE payments SET status = 'closed', problem = $2 WHERE id = $1 AND status IN ('creating', 'open')",
    [paymentId, problem],
  );
  const { rows } = await store.database.query("SELECT 1 FROM payments WHERE id = $1 AND status = 'paid'", [paymentId]);
  // The order stays as it is: a person has to look at it there.
  if (rows[0]) console.error(`payment ${paymentId} was paid, and is now in dispute or partly returned at the gateway`);
  return "closed" as const;
}

/**
 * Records a payment that arrived. It pays its order, unless the order is over or was paid by another one: then
 * the money goes back by itself.
 */
async function markPaid(store: Store, payment: Charged, chargedCents: number) {
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; test: boolean; sale_id: string | null }>(
      "SELECT status, test, sale_id FROM orders WHERE id = $1 FOR UPDATE",
      [payment.order_id],
    );
    const order = rows[0];
    const { rows: news } = await queries.query(
      "UPDATE payments SET status = 'paid', charged_cents = $2 WHERE id = $1 AND status <> 'paid' RETURNING id",
      [payment.id, chargedCents],
    );
    if (!order || !news[0]) return;
    if (order.status === "paid" || order.status === "canceled") return askRefund(queries, payment.id);

    const settled = order.sale_id !== null && (await isSettled(queries, order.sale_id, payment.order_id));
    const items = await lockItems(queries, payment.order_id, order.test);
    // Its units were let go when its time ended, and someone else may have them.
    if (order.status === "expired" && (settled || isShort(items))) {
      await queries.query(
        "UPDATE orders SET status = 'canceled', paid_at = now(), canceled_at = now(), paid_by = $2 WHERE id = $1",
        [payment.order_id, payment.id],
      );
      await askRefund(queries, payment.id);
      return (await announce(store, queries, payment.order_id)).canceled(settled ? "settled" : "no_units");
    }
    await payOrder(store, queries, payment.order_id, payment.id, items);
  });
}

const isShort = (items: OrderedItem[]) => items.some(({ free, quantity }) => free < quantity);

/** Makes an order paid by a payment: takes its units, and tells the customer and the team. */
async function payOrder(store: Store, queries: Queries, orderId: string, paymentId: string, items: OrderedItem[]) {
  const short = isShort(items);
  const { rows } = await queries.query<{ test: boolean; sale_id: string | null }>(
    `UPDATE orders SET status = 'paid', paid_at = now(), paid_by = $3, stock_short = $2 WHERE id = $1
     RETURNING test, sale_id`,
    [orderId, short, paymentId],
  );
  if (!rows[0]?.test) await takeUnits(queries, orderId, items);
  if (rows[0]?.sale_id) await tieOrder(store, queries, rows[0].sale_id, orderId);
  await (await announce(store, queries, orderId)).paid(short);
}

/** Pays a new order with money that was received before, without the site. No gateway knows of it. */
export async function payOutside(store: Store, queries: Queries, orderId: string) {
  const { rows } = await queries.query<{ id: string }>(
    `INSERT INTO payments (order_id, provider, method, status, charged_cents)
     SELECT id, 'outside', 'outside', 'paid', total_cents FROM orders WHERE id = $1 RETURNING id`,
    [orderId],
  );
  const { rows: order } = await queries.query<{ test: boolean }>("SELECT test FROM orders WHERE id = $1", [orderId]);
  const items = await lockItems(queries, orderId, order[0]?.test ?? true);
  await payOrder(store, queries, orderId, rows[0]?.id ?? "", items);
}

/**
 * Whether the sale of an order that expired no longer waits for its money: it has another order, was lost, or
 * was paid outside. Locks the sale, so that none of it happens meanwhile.
 */
async function isSettled(queries: Queries, saleId: string, orderId: string) {
  await queries.query("SELECT 1 FROM won_sales WHERE id = $1 FOR UPDATE", [saleId]);
  const { rows } = await queries.query(
    `SELECT 1 FROM won_sales WHERE id = $1 AND (order_id IS NOT NULL OR lost_at IS NOT NULL
       OR received OR received_by_team_at IS NOT NULL OR EXISTS (SELECT 1 FROM orders
         WHERE sale_id = won_sales.id AND id <> $2 AND status IN ('awaiting_payment', 'paid')))`,
    [saleId, orderId],
  );
  return rows.length > 0;
}

/** A refund that is not all of the payment: how much goes back, and what was taken from it. */
export interface Part {
  cents: number;
  kept: Kept;
}

/**
 * Leaves a payment to be returned, once, all of it or a part. `returnMoney` does it, or a person when no gateway
 * has the money.
 */
export async function askRefund(queries: Queries, paymentId: string, part: Part | null = null) {
  await queries.query(
    `INSERT INTO refunds (payment_id, cents, kept_shipping_cents, kept_return_cents, by_hand)
     SELECT id, COALESCE($2, CASE WHEN provider = 'outside' THEN charged_cents END), $3, $4, provider = 'outside'
     FROM payments WHERE id = $1
     ON CONFLICT (payment_id) DO NOTHING`,
    [paymentId, part?.cents ?? null, part?.kept.shippingCents ?? 0, part?.kept.returnCents ?? 0],
  );
}

/**
 * Records that a part of the money went back, when the store asked for a part. Answers whether the payment has a
 * refund at all.
 */
async function markPartly(store: Store, payment: Charged) {
  return store.database.transaction(async (queries) => {
    await queries.query("SELECT 1 FROM orders WHERE id = $1 FOR UPDATE", [payment.order_id]);
    await endPart(store, queries, payment, "asked_at IS NOT NULL");
    const { rows } = await queries.query("SELECT 1 FROM refunds WHERE payment_id = $1", [payment.id]);
    return rows.length > 0;
  });
}

/** Ends the refund of a part that waits, if it is as `which` says, and tells the customer. */
export async function endPart(store: Store, queries: Queries, payment: Pick<Charged, "id" | "order_id">, which: string) {
  const { rows } = await queries.query<{ cents: number }>(
    `UPDATE refunds SET status = 'done', done_at = now(), by_hand = false
     WHERE payment_id = $1 AND status = 'waiting' AND cents IS NOT NULL AND ${which} RETURNING cents`,
    [payment.id],
  );
  if (rows[0]) await (await announce(store, queries, payment.order_id)).returned(payment.id, rows[0].cents, true);
  return rows[0]?.cents ?? null;
}

/** Records that the gateway gave the money back, whether the store asked for it or a person did it there. */
async function markReturned(store: Store, payment: Charged, chargedCents: number) {
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; paid_by: string | null }>(
      `SELECT status, COALESCE(paid_by, (SELECT id FROM payments WHERE order_id = orders.id AND status = 'paid'
         ORDER BY created_at LIMIT 1)) AS paid_by FROM orders WHERE id = $1 FOR UPDATE`,
      [payment.order_id],
    );
    const { rows: before } = await queries.query<{ status: string }>("SELECT status FROM payments WHERE id = $1", [payment.id]);
    await queries.query("UPDATE payments SET status = 'paid', charged_cents = COALESCE(charged_cents, $2) WHERE id = $1", [
      payment.id,
      chargedCents,
    ]);
    await askRefund(queries, payment.id);
    // The customer was already told of a part that went back before.
    const { rows: told } = await queries.query<{ cents: number }>(
      "SELECT cents FROM refunds WHERE payment_id = $1 AND status = 'done' AND cents IS NOT NULL",
      [payment.id],
    );
    const { rows: news } = await queries.query(
      // Everything went back, so nothing was taken, whatever was asked for.
      `UPDATE refunds SET status = 'done', done_at = now(), by_hand = false, cents = NULL, kept_shipping_cents = 0,
         kept_return_cents = 0
       WHERE payment_id = $1 AND (status = 'waiting' OR cents IS NOT NULL) RETURNING id`,
      [payment.id],
    );
    if (!news[0]) return;
    const order = rows[0];
    // Or it was paid and returned there before the store heard of either. One given up long ago changes nothing.
    const unseen = ["awaiting_payment", "expired"].includes(order?.status ?? "") && before[0]?.status !== "closed";
    const outside = unseen || (order?.status === "paid" && order.paid_by === payment.id);
    if (outside) {
      await queries.query("UPDATE orders SET status = 'canceled', canceled_at = now(), paid_by = $2 WHERE id = $1", [
        payment.order_id,
        payment.id,
      ]);
      await dropLabel(queries, payment.order_id);
    }
    const emails = await announce(store, queries, payment.order_id);
    if (outside) await emails.canceled("outside");
    await emails.returned(payment.id, chargedCents - (told[0]?.cents ?? 0));
  });
}

interface OrderedItem {
  size_id: string;
  quantity: number;
  stock: number;
  tracked: boolean;
  /** Units left for this order. */
  free: number;
}

/** What an order has, with its sizes locked in the same order that everyone locks them. */
async function lockItems(queries: Queries, orderId: string, test: boolean) {
  await queries.query(
    `SELECT 1 FROM product_sizes WHERE id IN (SELECT size_id FROM order_items WHERE order_id = $1)
     ORDER BY id FOR UPDATE`,
    [orderId],
  );
  const { rows } = await queries.query<OrderedItem>(
    `SELECT order_items.size_id, order_items.quantity, product_sizes.stock, products.tracks_stock AS tracked,
       ${freeUnits("$2", "$1")} AS free
     FROM order_items JOIN product_sizes ON product_sizes.id = order_items.size_id
     JOIN products ON products.id = product_sizes.product_id
     WHERE order_items.order_id = $1 ORDER BY order_items.size_id`,
    [orderId, test],
  );
  return rows;
}

/** Takes the units of a paid order from the stock, and remembers how many there were to take. */
async function takeUnits(queries: Queries, orderId: string, items: OrderedItem[]) {
  for (const { size_id: sizeId, quantity, stock, tracked } of items) {
    const taken = tracked ? Math.min(stock, quantity) : 0;
    if (taken === 0) continue;
    await queries.query("UPDATE product_sizes SET stock = $2 WHERE id = $1", [sizeId, stock - taken]);
    await queries.query("UPDATE order_items SET taken = $3 WHERE order_id = $1 AND size_id = $2", [orderId, sizeId, taken]);
    await queries.query(
      "INSERT INTO stock_movements (size_id, from_quantity, to_quantity, reason) VALUES ($1, $2, $3, 'sale')",
      [sizeId, stock, stock - taken],
    );
  }
}

/** Puts back what a canceled order had taken. Nothing for a test, which took nothing. */
export async function returnUnits(queries: Queries, orderId: string) {
  await queries.query(
    `SELECT 1 FROM product_sizes WHERE id IN (SELECT size_id FROM order_items WHERE order_id = $1 AND taken > 0)
     ORDER BY id FOR UPDATE`,
    [orderId],
  );
  await queries.query(
    `WITH back AS (
       UPDATE product_sizes SET stock = stock + order_items.taken FROM order_items
       WHERE order_items.order_id = $1 AND order_items.size_id = product_sizes.id AND order_items.taken > 0
       RETURNING product_sizes.id, stock - order_items.taken AS before, stock AS after)
     INSERT INTO stock_movements (size_id, from_quantity, to_quantity, reason) SELECT id, before, after, 'cancel' FROM back`,
    [orderId],
  );
  await queries.query("UPDATE order_items SET taken = 0 WHERE order_id = $1", [orderId]);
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

/** Ends the Pix of an order, so that the same order is not paid in two ways. */
export async function endPix(store: Store, orderId: string) {
  // One without a code was never shown, so nobody can pay it.
  await store.database.query(
    `UPDATE payments SET status = 'closed' WHERE order_id = $1 AND status = 'creating' AND NOT ${isLost}`,
    [orderId],
  );
  const { rows } = await store.database.query<{ id: string }>(
    "SELECT id FROM payments WHERE order_id = $1 AND status = 'open' AND method = 'pix'",
    [orderId],
  );
  if (rows[0] && (await endPayment(store, rows[0].id).catch(unavailable)) === "open") throw new Refusal("unavailable");
}
