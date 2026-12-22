import { type OrderView, orderViews, type TeamOrder, type TeamOrderLine, type TeamOrders, type TeamShipment } from "@romantize/core";
import { formatCpf } from "@romantize/core";
import { readLog } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { gaveUp, paidBy, paidCents, readOrder, stageOf } from "./orders.ts";
import { orderNumber } from "./progress.ts";
import { Refusal } from "./refusal.ts";

const pageSize = 30;

/** SQL: whether the parcel or the label of a canceled order is still out there. */
const parcelOut = `(orders.status = 'canceled' AND EXISTS (SELECT 1 FROM shipments
  WHERE order_id = orders.id AND status IN ('buying', 'ready', 'posted', 'undelivered')))`;

/** SQL: whether a person has to return the money of a canceled order, or say that they did. */
const refundByHand = `(orders.status = 'canceled' AND EXISTS (SELECT 1 FROM refunds
  WHERE payment_id = ${paidBy} AND status = 'waiting' AND by_hand))`;

const waits = `(${parcelOut} OR ${refundByHand} OR ${gaveUp} OR COALESCE(${stageOf} IN ('paid', 'preparing', 'undelivered'), false))`;

const views: Record<OrderView, string> = {
  todo: waits,
  sent: `(COALESCE(${stageOf} = 'sent', false) AND NOT ${waits})`,
  done: `((orders.status = 'canceled' OR COALESCE(${stageOf} = 'delivered', false)) AND NOT ${waits})`,
  unpaid: "orders.status IN ('awaiting_payment', 'expired')",
  all: "true",
};

export async function countWaiting(queries: Queries) {
  const { rows } = await queries.query<{ count: number }>(`SELECT count(*)::integer AS count FROM orders WHERE ${waits}`);
  return rows[0]?.count ?? 0;
}

const accents = "ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ";
const plain = accents.normalize("NFD").replace(/\p{M}/gu, "");
/** A text to look for, as `foldedColumn` compares it: without accents, in lower case. */
export const foldText = (text: string) =>
  text.trim().replace(/\s+/g, " ").slice(0, 100).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const foldedColumn = (column: string) => `lower(translate(${column}, '${accents}', '${plain}'))`;

/**
 * The orders of a view, or the ones of every view that have the text `q`. What waits comes oldest first, and
 * the rest newest first. `after` is the number of the last one already shown.
 */
export async function listTeamOrders(
  queries: Queries,
  { show = "", q = "", after = "" }: { show?: string; q?: string; after?: string },
): Promise<TeamOrders> {
  const text = foldText(q);
  const view = text ? "all" : (orderViews.find((option) => option === show) ?? "todo");
  const [direction, next] = view === "todo" ? ["ASC", ">"] : ["DESC", "<"];
  const { rows } = await queries.query<Omit<TeamOrderLine, "createdAt"> & { createdAt: Date }>(
    `SELECT number, test, created_at AS "createdAt", name, total_cents AS "totalCents", pickup, status,
       ${stageOf} AS stage, ${gaveUp} AS "gaveUp", ${parcelOut} AS "parcelOut",
       ${refundByHand} AS "refundByHand",
       CASE WHEN paid_at IS NOT NULL THEN invoice_issued END AS "invoiceIssued",
       (SELECT json_agg(json_build_object('name', product_name, 'size', size_label, 'quantity', quantity)
          ORDER BY product_name, size_label) FROM order_items WHERE order_id = orders.id) AS items
     FROM orders
     WHERE ${views[view]} AND ($1::integer IS NULL OR number ${next} $1)
       AND ($2 = '' OR number::text = ltrim($2, '#') OR position($2 IN ${foldedColumn("name")}) > 0
         OR position($2 IN lower(email)) > 0)
     ORDER BY number ${direction} LIMIT $3`,
    [/^\d{1,9}$/.test(after) ? Number(after) : null, text, pageSize + 1],
  );
  return {
    orders: rows.slice(0, pageSize).map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    more: rows.length > pageSize,
  };
}

interface TeamRow {
  id: string;
  created_at: Date;
  paid_at: Date | null;
  delivered_at: Date | null;
  cpf: string;
  paid_cents: number;
  by_hand: boolean;
  stock_short: boolean;
  invoice_issued: boolean;
  parcel_out: boolean;
  was_sent: boolean;
}

/** SQL: whether a parcel ever left, or the order was handed over. */
export const wasSent = `(orders.sent_at IS NOT NULL OR orders.delivered_at IS NOT NULL OR EXISTS (SELECT 1 FROM shipments
  WHERE order_id = orders.id AND status IN ('posted', 'delivered', 'undelivered', 'returned')))`;

export async function readTeamOrder(queries: Queries, number: string): Promise<TeamOrder> {
  const { rows } = await queries.query<TeamRow>(
    `SELECT id, created_at, paid_at, delivered_at, cpf, stock_short, invoice_issued, ${parcelOut} AS parcel_out,
       ${wasSent} AS was_sent, ${paidCents} AS paid_cents, ${refundByHand} AS by_hand
     FROM orders WHERE number = $1`,
    [orderNumber(number)],
  );
  const row = rows[0];
  if (!row) throw new Refusal("not_found");
  const { order, whatsapp } = await readOrder(queries, row.id);
  const shipments = await queries.query<TeamShipment>(
    `SELECT provider, status, service, tracking, price_cents AS "priceCents", problem,
       cancel_asked_at IS NOT NULL AS canceling
     FROM shipments WHERE order_id = $1 AND status NOT IN ('canceled', 'returned')`,
    [row.id],
  );
  return {
    order,
    createdAt: row.created_at.toISOString(),
    paidAt: row.paid_at?.toISOString() ?? null,
    deliveredAt: row.delivered_at?.toISOString() ?? null,
    whatsapp,
    cpf: formatCpf(row.cpf),
    paidCents: row.paid_cents,
    refundByHand: row.by_hand,
    stockShort: row.stock_short,
    invoiceIssued: row.paid_at ? row.invoice_issued : null,
    wasSent: row.was_sent,
    parcelOut: row.parcel_out,
    shipment: shipments.rows[0] ?? null,
    history: await readLog(queries, 100, { area: "order", subject: String(order.number) }),
  };
}
