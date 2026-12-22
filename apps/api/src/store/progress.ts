import type { LogChange, Order, OrderStage } from "@romantize/core";
import { type Author, writeLog } from "../admin/log.ts";
import { Fields } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { announce } from "./announce.ts";
import { gaveUp, inPeriod, lastDay, openOrder, readOrder, stageOf, zone } from "./orders.ts";
import { Refusal } from "./refusal.ts";
import type { Store } from "./store.ts";

export interface Standing {
  id: string;
  number: number;
  status: Order["status"];
  stage: OrderStage | null;
  pickup: boolean;
  test: boolean;
  shipping_name: string;
  invoice_issued: boolean;
  paid_at: Date | null;
  gave_up: boolean;
  in_period: boolean;
}

/** Locks an order, so that whoever changes it next sees what this one did. */
export async function lockOrder(queries: Queries, column: "id" | "number", value: string | number): Promise<Standing> {
  await queries.query(`SELECT 1 FROM orders WHERE ${column} = $1 FOR UPDATE`, [value]);
  const { rows } = await queries.query<Standing>(
    `SELECT id, number, status, ${stageOf} AS stage, pickup, test, shipping_name, invoice_issued, paid_at,
       ${gaveUp} AS gave_up, ${inPeriod} AS in_period
     FROM orders WHERE ${column} = $1`,
    [value],
  );
  if (!rows[0]) throw new Refusal("not_found");
  return rows[0];
}

export interface Parcel {
  id: string;
  provider: "manual" | "simulated" | "melhor-envio";
  status: "buying" | "ready" | "posted" | "delivered" | "undelivered";
  service: string;
  tracking: string;
  carrier_id: string | null;
  canceling: boolean;
  price_cents: number | null;
  invoice_key: string;
  /** It may have been paid, whatever the provider answers about it. */
  pay_asked: boolean;
}

/** The parcel of an order that did not come back and was not canceled. */
export async function liveParcel(queries: Queries, orderId: string): Promise<Parcel | null> {
  const { rows } = await queries.query<Parcel>(
    `SELECT id, provider, status, service, tracking, carrier_id, cancel_asked_at IS NOT NULL AS canceling,
       price_cents, invoice_key, pay_asked_at IS NOT NULL AS pay_asked FROM shipments
     WHERE order_id = $1 AND status NOT IN ('canceled', 'returned') FOR UPDATE`,
    [orderId],
  );
  return rows[0] ?? null;
}

/** The number of an order in an address, or a refusal. */
export function orderNumber(text: string) {
  if (!/^\d{1,9}$/.test(text)) throw new Refusal("not_found");
  return Number(text);
}

type Work = (queries: Queries, order: Standing) => Promise<Omit<LogChange, "size"> | null>;

/** One step by someone of the team: the change, its line in the history and its email, or nothing. */
function step(store: Store, author: Author, number: string, work: Work) {
  return store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "number", orderNumber(number));
    const change = await work(queries, order);
    if (change) await logOrder(queries, author, order.number, change);
  });
}

/** The history has no data of the customer, only the number. */
export const logOrder = (queries: Queries, author: Author, number: number, ...changes: LogChange[]) =>
  writeLog(queries, author, "order", String(number), changes);

/** Nothing more leaves for a customer who asked to cancel, until someone decides. */
export function refuseAsked(order: Standing) {
  if (order.gave_up) throw new Refusal("asked_to_cancel");
}

const isStage = ({ stage }: Standing, ...stages: OrderStage[]) => stage !== null && stages.includes(stage);

/** `started` false takes back a preparation that was a mistake. */
export const startPreparing = (store: Store, author: Author, number: string, body: Record<string, unknown> = {}) =>
  step(store, author, number, async (queries, order) => {
    if (!isStage(order, "paid", "preparing")) throw new Refusal("not_now");
    refuseAsked(order);
    if (body.started === false) {
      if (order.stage === "paid") return null;
      // It could still be posted, by someone who sees an order that nobody prepares.
      if (await liveParcel(queries, order.id)) throw new Refusal("has_label");
      await queries.query("UPDATE orders SET preparing_at = NULL WHERE id = $1", [order.id]);
      return { field: "stage", from: "preparing", to: "paid" };
    }
    if (order.stage === "preparing") return null;
    await queries.query("UPDATE orders SET preparing_at = now() WHERE id = $1", [order.id]);
    return { field: "stage", from: "paid", to: "preparing" };
  });

/** With a `stage`, only while the order is still there. */
export const markInvoice = (store: Store, author: Author, number: string, body: Record<string, unknown>) =>
  step(store, author, number, async (queries, order) => {
    if (typeof body.issued !== "boolean") throw new Refusal("invalid", { issued: "invalid" });
    if (!order.paid_at || (body.stage !== undefined && body.stage !== order.stage)) throw new Refusal("not_now");
    if (order.invoice_issued === body.issued) return null;
    await queries.query("UPDATE orders SET invoice_issued = $2 WHERE id = $1", [order.id, body.issued]);
    return { field: "invoiceIssued", from: order.invoice_issued, to: body.issued };
  });

function readSent(body: Record<string, unknown>, usual: string) {
  const fields = new Fields();
  const carrier = fields.text("carrier", body.carrier, { max: 60 }) || usual;
  const tracking = fields.parsed("tracking", body.tracking, (text) => {
    const code = text.replace(/\s/g, "").toUpperCase();
    return /^[A-Z0-9.-]{1,40}$/.test(code) ? code : null;
  });
  if (!fields.valid) throw new Refusal("invalid", fields.problems);
  return { carrier, tracking: tracking ?? "" };
}

/**
 * Records a parcel that someone posted, or corrects what was written about it. `despite` says that it had left
 * before its customer asked to cancel.
 */
export const markSent = (store: Store, author: Author, number: string, body: Record<string, unknown>) =>
  step(store, author, number, async (queries, order) => {
    if (order.pickup || !isStage(order, "paid", "preparing", "sent")) throw new Refusal("not_now");
    if (order.stage !== "sent" && body.despite !== true) refuseAsked(order);
    const { carrier, tracking } = readSent(body, order.shipping_name);
    const before = await liveParcel(queries, order.id);
    if (before?.status === "posted" && before.service === carrier && before.tracking === tracking) return null;
    let id = before?.id ?? "";
    if (before) {
      // With another code, or another carrier when there is none, the parcel did not go with its label, so
      // where the label is no longer matters. One that was being canceled still is.
      await queries.query(
        `UPDATE shipments SET status = 'posted', service = $2, tracking = $3,
           by_hand = by_hand OR status = 'buying' OR tracking <> $3 OR ($3 = '' AND service <> $2) WHERE id = $1`,
        [id, carrier, tracking],
      );
    } else {
      const { rows } = await queries.query<{ id: string }>(
        `INSERT INTO shipments (order_id, provider, status, service, tracking, by_hand)
         VALUES ($1, 'manual', 'posted', $2, $3, true) RETURNING id`,
        [order.id, carrier, tracking],
      );
      id = rows[0]?.id ?? "";
    }
    await recordSent(queries, order.id);
    await (await announce(store, queries, order.id)).sent(id);
    return { field: "sent", from: before?.status === "posted" ? before.tracking : null, to: tracking || carrier };
  });

export const recordSent = (queries: Queries, orderId: string) =>
  queries.query(
    `UPDATE orders SET sent_at = COALESCE(sent_at, now()), preparing_at = COALESCE(preparing_at, now()),
       undelivered_at = NULL WHERE id = $1`,
    [orderId],
  );

/** `delivered` false takes back one that was a mistake. */
export const markDelivered = (store: Store, author: Author, number: string, body: Record<string, unknown>) =>
  step(store, author, number, async (queries, order) => {
    const parcel = await liveParcel(queries, order.id);
    if (body.delivered === false) {
      if (order.stage !== "delivered") throw new Refusal("not_now");
      await queries.query("UPDATE orders SET delivered_at = NULL WHERE id = $1", [order.id]);
      // The carrier would say again what the person just corrected.
      if (parcel) await queries.query("UPDATE shipments SET status = 'posted', by_hand = true WHERE id = $1", [parcel.id]);
      return { field: "delivered", from: true, to: false };
    }
    if (order.stage === "delivered") return null;
    const ready = order.pickup ? isStage(order, "paid", "preparing") : isStage(order, "sent", "undelivered");
    if (!ready) throw new Refusal("not_now");
    if (parcel) await queries.query("UPDATE shipments SET status = 'delivered' WHERE id = $1", [parcel.id]);
    await recordDelivered(store, queries, order.id);
    return { field: "delivered", from: false, to: true };
  });

export async function recordDelivered(store: Store, queries: Queries, orderId: string) {
  const { rows } = await queries.query<{ at: Date }>(
    "UPDATE orders SET delivered_at = now(), undelivered_at = NULL WHERE id = $1 RETURNING delivered_at AS at",
    [orderId],
  );
  if (rows[0]) await (await announce(store, queries, orderId)).delivered(rows[0].at);
}

/** The parcel is back. A paid order can then be sent again; a canceled one is over. */
export const markBack = (store: Store, author: Author, number: string) =>
  step(store, author, number, async (queries, order) => {
    const parcel = await liveParcel(queries, order.id);
    const out = parcel?.status === "posted" || parcel?.status === "undelivered";
    if (!parcel || !out || !(order.status === "canceled" || isStage(order, "sent", "undelivered"))) {
      throw new Refusal("not_now");
    }
    await queries.query("UPDATE shipments SET status = 'returned' WHERE id = $1", [parcel.id]);
    await queries.query("UPDATE orders SET sent_at = NULL, undelivered_at = NULL WHERE id = $1 AND status = 'paid'", [
      order.id,
    ]);
    return { field: "returned", from: null, to: true };
  });

function readDay(value: unknown) {
  const fields = new Fields();
  const day = fields.parsed("day", value, (text) => {
    const date = new Date(`${text}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(`${text}T`) ? text : null;
  });
  if (!day) fields.refuse("day", "required");
  if (!fields.valid) throw new Refusal("invalid", fields.problems);
  return day;
}

/** The customer wrote to give up the purchase, by email or WhatsApp. What counts is the day of the message. */
export const recordGaveUp = (store: Store, author: Author, number: string, body: Record<string, unknown>) =>
  step(store, author, number, async (queries, order) => {
    if (order.status !== "paid" || order.gave_up) throw new Refusal("not_now");
    const day = readDay(body.day);
    const today = `(now() ${zone})::date`;
    const { rows } = await queries.query(
      `UPDATE orders SET withdrawal_closed_at = NULL, withdrawal_asked_at =
         CASE WHEN $2::date = ${today} THEN now() ELSE greatest(paid_at, ($2::date + time '12:00') ${zone}) END
       WHERE id = $1 AND $2::date BETWEEN (paid_at ${zone})::date AND ${today}
         AND (delivered_at IS NULL OR $2::date <= ${lastDay}) RETURNING id`,
      [order.id, day],
    );
    if (!rows[0]) throw new Refusal("invalid", { day: "invalid" });
    await (await announce(store, queries, order.id)).gaveUp();
    return { field: "gaveUp", from: null, to: day };
  });

/** The customer changed their mind after giving up, and told the team. */
export const keepOrder = (store: Store, author: Author, number: string) =>
  step(store, author, number, async (queries, order) => {
    if (!order.gave_up) throw new Refusal("not_now");
    await queries.query("UPDATE orders SET withdrawal_closed_at = now() WHERE id = $1", [order.id]);
    await (await announce(store, queries, order.id)).kept();
    return { field: "gaveUp", from: true, to: false };
  });

/** The customer asks to cancel a paid order. It only tells the team, which cancels it and returns the money. */
export async function withdraw(store: Store, number: string, key: string): Promise<Order> {
  const id = await openOrder(store.database, number, key);
  await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "id", id);
    if (order.gave_up) return;
    if (order.status !== "paid" || !order.in_period) throw new Refusal("not_withdrawable");
    await queries.query("UPDATE orders SET withdrawal_asked_at = now(), withdrawal_closed_at = NULL WHERE id = $1", [id]);
    const news = await announce(store, queries, id);
    await news.gaveUp();
    await news.gaveUpNotice();
  });
  return (await readOrder(store.database, id)).order;
}
