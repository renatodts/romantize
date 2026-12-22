import { type LogChange, type Order, type OrderStatus, type Paid, parsePrice, refundOf } from "@romantize/core";
import { Fields } from "../admin/fields.ts";
import type { Author } from "../admin/log.ts";
import { announce } from "./announce.ts";
import { openOrder, paidBy, paidCents, readOrder } from "./orders.ts";
import { logged } from "./outside.ts";
import { callOffNow, dropLabel } from "./parcels.ts";
import { askRefund, checkPayment, endPix, isLost, returnUnits } from "./payments.ts";
import { lockOrder, logOrder, orderNumber, type Standing } from "./progress.ts";
import { returnMoney } from "./refunds.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { receivedSaleOf } from "./sales.ts";
import type { Store } from "./store.ts";
import { wasSent } from "./team-orders.ts";

/**
 * Calls off an order for its customer, while it waits for payment. Its payment ends first, so that nothing is
 * paid afterwards. Only the team ends a paid one.
 */
export async function cancelOrder(store: Store, number: string, key: string): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  const { rows } = await store.database.query<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = $1", [id]);
  if (rows[0]?.status === "awaiting_payment") await cancelWaiting(store, id);
  const { order } = await readOrder(store.database, id);
  // It may have been paid at that moment, which is not what the customer agreed to.
  if (order.status !== "canceled") throw new Refusal("not_cancelable");
  return order;
}

interface Ending {
  /** Who of the team asked, or nobody when it was the customer or superbaileys. */
  author?: Author;
  /** The team says that the money of its sale came without the site. */
  received?: boolean;
}

export async function cancelWaiting(store: Store, orderId: string, { author, received }: Ending = {}) {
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
    const saleLink = await receivedSaleOf(store, queries, orderId, received);
    await (await announce(store, queries, orderId)).canceled(saleLink ? "received" : "unpaid", saleLink);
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
  /** The form, with who pays what. */
  body: Record<string, unknown>;
}

/** The team cancels at any stage. What they saw goes along, because it decides what they agreed to. */
export async function cancelByTeam(store: Store, author: Author, number: string, body: Record<string, unknown>) {
  const team = { author, shown: body.stage, body };
  const order = await store.database.transaction((queries) => lockOrder(queries, "number", orderNumber(number)));
  if (order.status === "paid") return cancelPaid(store, order.id, team);
  if (order.status !== "awaiting_payment") throw new Refusal(isShown(order, team) ? "not_now" : "changed_elsewhere");
  if (!isShown(order, team)) throw new Refusal("changed_elsewhere");
  await cancelWaiting(store, order.id, { author });
  const { rows } = await store.database.query<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = $1", [order.id]);
  // It was paid at that moment, and nobody agreed to return the money.
  if (rows[0]?.status !== "canceled") throw new Refusal("changed_elsewhere");
}

const isShown = ({ stage, status }: Standing, { shown }: Team) => shown === (stage ?? status);

/** Mercado Pago returns a Pix for 180 days, and no payment made there can be returned after that. */
const refundable = `COALESCE(orders.paid_at > now() - interval '180 days'
  OR (SELECT provider = 'outside' FROM payments WHERE id = orders.paid_by), false)`;

/**
 * What goes back, by the choices of the team. A page that says nothing about them returns everything. Whatever
 * it showed must be what is returned.
 */
function readRefund(paid: Paid, { shippingBy, returnBy, returnPrice, refundCents }: Record<string, unknown>) {
  const fields = new Fields();
  const byCustomer = returnBy === "customer";
  const returnCents = (byCustomer && fields.parsed("returnPrice", returnPrice, parsePrice)) || 0;
  const refund = refundOf(paid, {
    shippingBy: shippingBy === "customer" ? "customer" : "store",
    returnBy: byCustomer ? "customer" : "store",
    returnCents,
  });
  if (refund.cents <= 0) fields.refuse(returnCents ? "returnPrice" : "shippingBy", "invalid");
  if (!fields.valid) throw new Refusal("invalid", fields.problems);
  if (refundCents === undefined ? !refund.isWhole : refundCents !== refund.cents) throw new Refusal("changed_elsewhere");
  const changes: LogChange[] = [];
  if (refund.kept.shippingCents) changes.push({ field: "shippingByCustomer", from: null, to: refund.kept.shippingCents });
  if (byCustomer && paid.wasSent) changes.push({ field: "returnByCustomer", from: null, to: refund.kept.returnCents });
  return { part: refund.isWhole ? null : { cents: refund.cents, kept: refund.kept }, changes };
}

/** Leaves the refund written, and the money goes back even if the gateway is silent now. */
async function cancelPaid(store: Store, orderId: string, team: Team) {
  const canceled = await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "id", orderId);
    if (!isShown(order, team)) throw new Refusal("changed_elsewhere");
    if (order.status !== "paid") return null;
    const { rows } = await queries.query<Paid & { paymentId: string | null; inTime: boolean }>(
      `SELECT ${refundable} AS "inTime", ${wasSent} AS "wasSent", ${paidBy} AS "paymentId", ${paidCents} AS "paidCents",
         total_cents AS "totalCents", shipping_cents AS "shippingCents"
       FROM orders WHERE id = $1`,
      [orderId],
    );
    const paid = rows[0];
    const paymentId = paid?.paymentId;
    if (!paid || !paymentId) throw new Refusal("not_cancelable");
    if (!paid.inTime) throw new Refusal("refund_over");
    const { part, changes } = readRefund(paid, team.body);
    await queries.query("UPDATE orders SET status = 'canceled', canceled_at = now() WHERE id = $1", [orderId]);
    // What left the store is counted by the team when it is back.
    if (!paid.wasSent) await returnUnits(queries, orderId);
    const parcelId = await dropLabel(queries, orderId);
    await askRefund(queries, paymentId, part);
    await (await announce(store, queries, orderId)).canceled("team");
    const canceled = { field: "canceled", from: String(team.shown), to: true };
    await logOrder(queries, team.author, order.number, canceled, ...changes);
    return { paymentId, parcelId };
  });
  if (!canceled) return;
  // The job goes on with either if nobody answers now.
  await returnMoney(store, canceled.paymentId).catch(logged);
  if (canceled.parcelId) await callOffNow(store, canceled.parcelId).catch(logged);
}
