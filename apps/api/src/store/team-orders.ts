import { type BoardOrder, type BoardTalk, formatCpf, type TeamOrder } from "@romantize/core";
import { readLog } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { conversationOf, crmTrouble, lastFailed, readMessages, talkOf } from "./messages.ts";
import { addressLines, gaveUp, inPeriod, orderLink, paidBy, paidCents, readOrder, stageOf, zone } from "./orders.ts";
import { orderNumber } from "./progress.ts";
import { Refusal } from "./refusal.ts";
import { isOver } from "./sales.ts";
import type { Store } from "./store.ts";

/** SQL: whether a parcel ever left, or the order was handed over. */
export const wasSent = `(orders.sent_at IS NOT NULL OR orders.delivered_at IS NOT NULL OR EXISTS (SELECT 1 FROM shipments
  WHERE order_id = orders.id AND status IN ('posted', 'delivered', 'undelivered', 'returned')))`;

/** SQL: whether the parcel or the label of a canceled order is still out there. */
const parcelOut = `(orders.status = 'canceled' AND EXISTS (SELECT 1 FROM shipments
  WHERE order_id = orders.id AND status IN ('buying', 'ready', 'posted', 'undelivered')))`;

/** SQL: whether a person has to return the money of a canceled order, or say that they did. */
const refundByHand = `(orders.status = 'canceled' AND EXISTS (SELECT 1 FROM refunds
  WHERE payment_id = ${paidBy} AND status = 'waiting' AND by_hand))`;

/** SQL: whether the gateway did not return the money of a canceled order in a day, and nobody took it over. */
const refundLate = `(orders.status = 'canceled' AND EXISTS (SELECT 1 FROM refunds
  WHERE payment_id = ${paidBy} AND status = 'waiting' AND NOT by_hand AND created_at < now() - interval '1 day'))`;

const isCanceling = `(${gaveUp} OR ${parcelOut} OR ${refundByHand} OR ${refundLate})`;

/** SQL: whether an order waits for the team. */
export const waits = `(${isCanceling} OR COALESCE(${stageOf} IN ('paid', 'preparing', 'undelivered'), false))`;

/**
 * SQL: the column of the board, or null for an order that is only in the list. One of the site that was not paid
 * stays for a day, unless its customer tried again.
 */
export const columnOf = `(CASE
  WHEN ${isCanceling} THEN 'canceling'
  WHEN orders.status = 'awaiting_payment' THEN 'customer'
  WHEN orders.status = 'expired' AND orders.sale_id IS NULL AND orders.expires_at > now() - interval '24 hours'
    AND NOT EXISTS (SELECT 1 FROM orders AS newer WHERE lower(newer.email) = lower(orders.email) AND newer.number > orders.number)
    THEN 'customer'
  WHEN ${stageOf} IN ('paid', 'preparing') THEN ${stageOf}
  WHEN ${stageOf} IN ('sent', 'undelivered') THEN 'sent'
  WHEN ${stageOf} = 'delivered' AND ${inPeriod} THEN 'done' END)`;

/** SQL: whether the sale of an order changed in the CRM after it was paid, and nobody looked at that. */
const saleChanged = `EXISTS (SELECT 1 FROM won_sales WHERE order_id = orders.id AND late_at IS NOT NULL
  AND late_terms IS DISTINCT FROM checked_terms AND orders.status <> 'canceled')`;

const labelRefused = `(${stageOf} IN ('paid', 'preparing') AND EXISTS (SELECT 1 FROM shipments
  WHERE order_id = orders.id AND status IN ('buying', 'ready') AND problem <> ''))`;

/** SQL: whether an order does not go on without a person looking at what happened. */
export const needsLook = `COALESCE(${stageOf} = 'undelivered' OR (${stageOf} IN ('paid', 'preparing') AND orders.stock_short)
  OR ${labelRefused} OR ${saleChanged}, false)`;

const accents = "ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ";
const plain = accents.normalize("NFD").replace(/\p{M}/gu, "");
/** A text to look for, as `foldedColumn` compares it: without accents, in lower case. */
export const foldText = (text: string) =>
  text.trim().replace(/\s+/g, " ").slice(0, 100).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const foldedColumn = (column: string) => `lower(translate(${column}, '${accents}', '${plain}'))`;

/**
 * The day an order has to leave by: `days` working days after `paidOn`, both as `2026-12-31`. Without any day to
 * prepare it is the same day, or the Monday after a weekend.
 */
export function dueDay(paidOn: string, days: number) {
  const day = new Date(`${paidOn}T12:00:00Z`);
  const isWeekend = () => day.getUTCDay() % 6 === 0;
  const next = () => day.setUTCDate(day.getUTCDate() + 1);
  for (let left = days; left > 0; ) {
    next();
    if (!isWeekend()) left -= 1;
  }
  while (isWeekend()) next();
  return day.toISOString().slice(0, 10);
}

type CardRow = Omit<BoardOrder, keyof BoardTalk | "kind" | "address" | "createdAt" | "askedAt" | "deliveredAt" | "expiresAt" | "dueDay" | "late" | "payLink" | "trackLink" | "emailFailedAt"> & {
  key: string;
  place: Omit<Parameters<typeof addressLines>[0], "pickup">;
  createdAt: Date;
  askedAt: Date | null;
  deliveredAt: Date | null;
  expiresAt: Date;
  emailFailedAt: Date | null;
  /** Only while it waits to leave. */
  paidOn: string | null;
  today: string;
  /** Whether a new payment would be accepted, but for a card in review. */
  payable: boolean;
  days: number | null;
  conversation: string | null;
  trouble: BoardTalk["crmTrouble"];
};

/** SQL: the messages of an order, those of its sale among them. */
const aboutOrder = "order_id = orders.id OR sale_id = orders.sale_id";

/** The orders that `chosen` selects, as SQL that comes after `FROM orders`. */
export async function readOrderCards(store: Store, queries: Queries, chosen: string, params: unknown[]): Promise<BoardOrder[]> {
  const { rows } = await queries.query<CardRow>(
    `SELECT id, number, access_key AS key, test, created_at AS "createdAt", name, whatsapp, email, total_cents AS "totalCents",
       pickup, json_build_object('street', street, 'street_number', street_number, 'complement', complement,
         'district', district, 'city', city, 'state', state, 'cep', cep) AS place, status, ${stageOf} AS stage, ${columnOf} AS "column", ${needsLook} AS alert,
       CASE WHEN ${gaveUp} THEN withdrawal_asked_at END AS "askedAt", ${wasSent} AS "wasSent",
       ${parcelOut} AS "parcelOut", ${refundByHand} AS "refundByHand", ${refundLate} AS "refundLate",
       CASE WHEN status = 'canceled' THEN (SELECT COALESCE(refunds.cents, ${paidCents}) FROM refunds
         WHERE payment_id = ${paidBy}) END AS "refundCents",
       CASE WHEN paid_at IS NOT NULL THEN invoice_issued END AS "invoiceIssued", stock_short AS "stockShort",
       preparing_at IS NOT NULL AS prepared, delivered_at AS "deliveredAt", expires_at AS "expiresAt",
       CASE WHEN ${stageOf} IN ('paid', 'preparing') THEN to_char(paid_at ${zone}, 'YYYY-MM-DD') END AS "paidOn",
       to_char(now() ${zone}, 'YYYY-MM-DD') AS today, (SELECT preparation_days FROM store_settings) AS days,
       EXISTS (SELECT 1 FROM payments WHERE order_id = orders.id AND method = 'card'
         AND status IN ('creating', 'open')) AS checking,
       status = 'awaiting_payment' AND expires_at > now()
         AND NOT EXISTS (SELECT 1 FROM won_sales WHERE id = orders.sale_id AND ${isOver}) AS payable,
       ${lastFailed(aboutOrder)} AS "emailFailedAt", ${crmTrouble(aboutOrder)} AS trouble,
       ${conversationOf(store, "orders.whatsapp", "(SELECT contact_id FROM won_sales WHERE id = orders.sale_id)")} AS conversation,
       (SELECT json_agg(json_build_object('name', product_name, 'size', size_label, 'quantity', quantity)
          ORDER BY product_name, size_label) FROM order_items WHERE order_id = orders.id) AS items,
       (SELECT json_build_object('provider', provider, 'status', status, 'service', service, 'tracking', tracking,
          'priceCents', price_cents, 'problem', problem, 'canceling', cancel_asked_at IS NOT NULL,
          'byHand', by_hand OR provider = 'manual')
        FROM shipments WHERE order_id = orders.id AND status NOT IN ('canceled', 'returned')) AS shipment,
       (SELECT json_build_object('id', id, 'externalId', external_id, 'createdAt', created_at, 'changed', ${saleChanged},
          'version', GREATEST(version, (next->>'version')::float8))
        FROM won_sales WHERE id = orders.sale_id) AS sale
     FROM orders ${chosen}`,
    params,
  );
  return rows.map(({ key, place, paidOn, today, days, payable, conversation, trouble, ...row }) => {
    const due = paidOn && days !== null ? dueDay(paidOn, days) : null;
    return {
      kind: "order",
      ...row,
      ...talkOf(store, row, { conversation, trouble }),
      address: addressLines({ ...place, pickup: row.pickup }),
      createdAt: row.createdAt.toISOString(),
      askedAt: row.askedAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      dueDay: due,
      late: due !== null && due < today,
      payLink: payable && !row.checking ? orderLink(store, { number: row.number, key }) : null,
      trackLink: row.stage === "sent" ? orderLink(store, { number: row.number, key }) : null,
      emailFailedAt: row.emailFailedAt?.toISOString() ?? null,
    };
  });
}

interface TeamRow {
  id: string;
  created_at: Date;
  paid_at: Date | null;
  sent_at: Date | null;
  cpf: string;
  paid_cents: number;
}

export async function readTeamOrder(store: Store, number: string): Promise<TeamOrder> {
  const { database } = store;
  const { rows } = await database.query<TeamRow>(
    `SELECT id, created_at, paid_at, sent_at, cpf, ${paidCents} AS paid_cents FROM orders WHERE number = $1`,
    [orderNumber(number)],
  );
  const row = rows[0];
  if (!row) throw new Refusal("not_found");
  const [card] = await readOrderCards(store, database, "WHERE id = $1", [row.id]);
  if (!card) throw new Refusal("not_found");
  const { order, whatsapp } = await readOrder(database, row.id);
  return {
    card,
    order,
    createdAt: card.createdAt,
    paidAt: row.paid_at?.toISOString() ?? null,
    sentAt: row.sent_at?.toISOString() ?? null,
    deliveredAt: card.deliveredAt,
    whatsapp,
    cpf: formatCpf(row.cpf),
    paidCents: row.paid_cents,
    refundByHand: card.refundByHand,
    stockShort: card.stockShort,
    invoiceIssued: card.invoiceIssued,
    wasSent: card.wasSent,
    parcelOut: card.parcelOut,
    shipment: card.shipment,
    history: await readLog(database, 100, { area: "order", subject: String(order.number) }),
    messages: await readMessages(database, card),
  };
}
