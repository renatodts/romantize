import type { Order, OrderStatus } from "@romantize/core";
import type { Author } from "../admin/log.ts";
import { announce } from "./announce.ts";
import { openOrder, readOrder } from "./orders.ts";
import { logged } from "./outside.ts";
import { callOffNow, dropLabel } from "./parcels.ts";
import { askRefund, checkPayment, endPix, isLost, returnUnits } from "./payments.ts";
import { lockOrder, logOrder, orderNumber, type Standing } from "./progress.ts";
import { returnMoney } from "./refunds.ts";
import { Refusal, unavailable } from "./refusal.ts";
import type { Store } from "./store.ts";
import { wasSent } from "./team-orders.ts";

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
  } else if (rows[0]?.status !== "canceled") throw new Refusal("not_cancelable");
  return (await readOrder(store.database, id)).order;
}

/** `author`: who of the team asked, or nobody when it was the customer or superbaileys. */
export async function cancelWaiting(store: Store, orderId: string, author?: Author) {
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
    if (author) {
      const { number } = await lockOrder(queries, "id", orderId);
      await logOrder(queries, author, number, { field: "canceled", from: "awaiting_payment", to: true });
    }
  });
}

/** Someone of the team, and where the order was on their page. */
interface Team {
  author: Author;
  shown: unknown;
}

/** The team cancels at any stage. What they saw goes along, because it decides what they agreed to. */
export async function cancelByTeam(store: Store, author: Author, number: string, body: Record<string, unknown>) {
  const team = { author, shown: body.stage };
  const order = await store.database.transaction((queries) => lockOrder(queries, "number", orderNumber(number)));
  if (order.status === "paid") return cancelPaid(store, order.id, team);
  if (order.status !== "awaiting_payment") throw new Refusal(isShown(order, team) ? "not_now" : "changed_elsewhere");
  if (!isShown(order, team)) throw new Refusal("changed_elsewhere");
  await cancelWaiting(store, order.id, author);
  const { rows } = await store.database.query<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = $1", [order.id]);
  // It was paid at that moment, and nobody agreed to return the money.
  if (rows[0]?.status !== "canceled") throw new Refusal("changed_elsewhere");
}

const isShown = ({ stage, status }: Standing, { shown }: Team) => shown === (stage ?? status);

/** Mercado Pago returns a Pix for 180 days, and no payment made there can be returned after that. */
const refundable = `COALESCE(orders.paid_at > now() - interval '180 days'
  OR (SELECT provider = 'outside' FROM payments WHERE id = orders.paid_by), false)`;

async function cancelPaid(store: Store, orderId: string, team?: Team) {
  const canceled = await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "id", orderId);
    if (team && !isShown(order, team)) throw new Refusal("changed_elsewhere");
    if (order.status !== "paid") return null;
    const { rows } = await queries.query<{ paid_by: string | null; refundable: boolean; was_sent: boolean }>(
      `SELECT ${refundable} AS refundable, ${wasSent} AS was_sent, COALESCE(paid_by, (SELECT id FROM payments
         WHERE order_id = orders.id AND status = 'paid' ORDER BY created_at LIMIT 1)) AS paid_by
       FROM orders WHERE id = $1`,
      [orderId],
    );
    const { paid_by: paymentId = null, refundable: inTime = false, was_sent: left = true } = rows[0] ?? {};
    if (!paymentId || (!team && !order.can_cancel)) throw new Refusal("not_cancelable");
    if (!inTime) throw new Refusal("refund_over");
    await queries.query("UPDATE orders SET status = 'canceled', canceled_at = now() WHERE id = $1", [orderId]);
    // What left the store is counted by the team when it is back.
    if (!left) await returnUnits(queries, orderId);
    const parcelId = await dropLabel(queries, orderId);
    await askRefund(queries, paymentId);
    await (await announce(store, queries, orderId)).canceled(team ? "team" : "asked");
    if (team) await logOrder(queries, team.author, order.number, { field: "canceled", from: String(team.shown), to: true });
    return { paymentId, parcelId };
  });
  if (!canceled) return;
  // The job goes on with either if nobody answers now.
  await returnMoney(store, canceled.paymentId).catch(logged);
  if (canceled.parcelId) await callOffNow(store, canceled.parcelId).catch(logged);
}
