import type { Order, OrderStatus } from "@romantize/core";
import { announce } from "./announce.ts";
import { isRecent, openOrder, readOrder } from "./orders.ts";
import { logged } from "./outside.ts";
import { askRefund, checkPayment, endPix, isLost, returnUnits } from "./payments.ts";
import { returnMoney } from "./refunds.ts";
import { Refusal, unavailable } from "./refusal.ts";
import type { Store } from "./store.ts";

/**
 * Calls off an order. One that waits ends its payment first, so that nothing is paid afterwards. A paid one
 * leaves its refund written, and the money goes back even if the gateway is silent now.
 * `paid` is what the customer was told: whoever agreed to lose nothing sees first that the payment arrived.
 */
export async function cancelOrder(store: Store, number: string, key: string, paid: boolean): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  const { rows } = await store.database.query<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = $1", [id]);
  if (rows[0]?.status === "awaiting_payment") await cancelWaiting(store, id);
  else if (rows[0]?.status === "paid") {
    if (paid) await cancelPaid(store, id);
  }
  else if (rows[0]?.status !== "canceled") throw new Refusal("not_cancelable");
  return (await readOrder(store.database, id)).order;
}

async function cancelWaiting(store: Store, orderId: string) {
  const { rows: cards } = await store.database.query<{ id: string }>(
    `SELECT id FROM payments
     WHERE order_id = $1 AND method = 'card' AND (status = 'open' OR (status = 'creating' AND ${isLost}))`,
    [orderId],
  );
  if (cards[0]) {
    const state = await checkPayment(store, cards[0].id).catch(unavailable);
    if (state !== "closed" && state !== "paid") throw new Refusal("card_checking");
  }
  await endPix(store, orderId);
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [
      orderId,
    ]);
    if (rows[0]?.status !== "awaiting_payment") return;
    const { rows: open } = await queries.query<{ method: string }>(
      "SELECT method FROM payments WHERE order_id = $1 AND status IN ('creating', 'open')",
      [orderId],
    );
    // Asked for just now, in another tab.
    if (open[0]) throw new Refusal(open[0].method === "card" ? "card_checking" : "unavailable");
    await queries.query("UPDATE orders SET status = 'canceled', canceled_at = now() WHERE id = $1", [orderId]);
    await (await announce(store, queries, orderId)).canceled("unpaid");
  });
}

async function cancelPaid(store: Store, orderId: string) {
  const paymentId = await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ status: OrderStatus; recent: boolean; paid_by: string | null }>(
      `SELECT status, ${isRecent} AS recent, COALESCE(paid_by, (SELECT id FROM payments
         WHERE order_id = orders.id AND status = 'paid' ORDER BY created_at LIMIT 1)) AS paid_by
       FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = rows[0];
    if (order?.status !== "paid") return null;
    if (!order.recent || !order.paid_by) throw new Refusal("not_cancelable");
    await queries.query("UPDATE orders SET status = 'canceled', canceled_at = now() WHERE id = $1", [orderId]);
    await returnUnits(queries, orderId);
    await askRefund(queries, order.paid_by);
    await (await announce(store, queries, orderId)).canceled("asked");
    return order.paid_by;
  });
  // The job goes on with it if the gateway does not answer now.
  if (paymentId) await returnMoney(store, paymentId).catch(logged);
}
