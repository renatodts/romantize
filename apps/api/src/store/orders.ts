import { createHash, timingSafeEqual } from "node:crypto";
import { formatCep, formatWhatsapp, type Order, type OrderAccess, type OrderCard, type OrderStage, type OrderStatus } from "@romantize/core";
import type { Queries } from "../database.ts";
import { Refusal } from "./refusal.ts";
import type { Store } from "./store.ts";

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
  paid_by: string | null;
  pickup: boolean;
  stage: OrderStage | null;
  can_cancel: boolean;
  in_period: boolean;
  withdraw_until: string | null;
  gave_up_at: Date | null;
}

interface CardRow {
  status: "creating" | "open" | "paid" | "closed";
  installments: number;
  charged_cents: number | null;
  problem: string | null;
}

function cardOf({ status, installments, charged_cents: chargedCents, problem }: CardRow): OrderCard {
  if (status === "paid") return { state: "paid", installments, chargedCents, problem: null };
  if (status !== "closed") return { state: "checking", installments, chargedCents: null, problem: null };
  return { state: "refused", installments, chargedCents: null, problem: problem ?? "not_made" };
}

/** SQL: where a paid order is. Null for any other. */
export const stageOf = `(CASE WHEN orders.status <> 'paid' THEN NULL
  WHEN orders.delivered_at IS NOT NULL THEN 'delivered' WHEN orders.undelivered_at IS NOT NULL THEN 'undelivered'
  WHEN orders.sent_at IS NOT NULL THEN 'sent' WHEN orders.preparing_at IS NOT NULL THEN 'preparing' ELSE 'paid' END)`;

/** SQL: whether the customer gave up a paid order, and the team did not end it. */
export const gaveUp =
  "(orders.status = 'paid' AND orders.withdrawal_asked_at IS NOT NULL AND orders.withdrawal_closed_at IS NULL)";

/**
 * SQL: whether a paid order can still be canceled by its customer, without anyone of the team. Once the
 * preparation starts, the parcel may leave before anybody says so.
 */
export const isLoose = `(orders.status = 'paid' AND COALESCE(orders.paid_at > now() - interval '7 days', false)
  AND orders.preparing_at IS NULL AND orders.sent_at IS NULL AND orders.delivered_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM shipments WHERE order_id = orders.id AND status <> 'canceled'))`;

export const zone = "AT TIME ZONE 'America/Sao_Paulo'";
/** The law gives 7 days after the day of the delivery. A withdrawal that was set aside gives them again. */
export const lastDay = `((greatest(orders.delivered_at, orders.withdrawal_closed_at) ${zone})::date + 7)`;
/** SQL: whether the customer can still give up at some time. Without a delivery the period does not end. */
export const periodLasts = (at: string) => `(orders.delivered_at IS NULL OR ${at} < (${lastDay} + 1)::timestamp ${zone})`;
export const inPeriod = periodLasts("now()");

/** SQL: the payment of an order that was paid. The version before cards did not write which one it was. */
export const paidBy = `COALESCE(orders.paid_by, (SELECT id FROM payments WHERE order_id = orders.id AND status = 'paid'
  ORDER BY created_at LIMIT 1))`;
/** SQL: what it was paid for, with the interest of the installments. */
export const paidCents = `COALESCE((SELECT charged_cents FROM payments WHERE id = ${paidBy}), orders.total_cents)`;

const shipmentOf = (row: { service: string; tracking: string; provider: string }, test: boolean) => ({
  carrier: row.service,
  code: row.tracking,
  // Melhor Envio's own page, for its own labels. A test one leads nowhere.
  url:
    row.provider === "melhor-envio" && row.tracking && !test
      ? `https://www.melhorrastreio.com.br/rastreio/${encodeURIComponent(row.tracking)}`
      : null,
});

/** The order as its page and its emails show it. */
export async function readOrder(queries: Queries, id: string) {
  const { rows } = await queries.query<OrderRow>(
    `SELECT *, ${stageOf} AS stage, ${isLoose} AS can_cancel, ${inPeriod} AS in_period,
       CASE WHEN delivered_at IS NOT NULL THEN to_char(${lastDay}, 'YYYY-MM-DD') END AS withdraw_until,
       CASE WHEN ${gaveUp} THEN withdrawal_asked_at END AS gave_up_at
     FROM orders WHERE id = $1`,
    [id],
  );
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
     FROM payments WHERE order_id = $1 AND status = 'open' AND method = 'pix'`,
    [id],
  );
  const tries = await queries.query<{ method: "pix" | "card" } & CardRow>(
    `SELECT method, status, installments, charged_cents, problem FROM payments
     WHERE order_id = $1 ORDER BY id = $2 DESC NULLS LAST, status = 'paid' DESC, created_at DESC`,
    [id, row.paid_by],
  );
  // One that was paid twice had the other payment returned before, which is not part of canceling it.
  const refunds = await queries.query<{ waiting: boolean; cents: number; shipping: number; back: number; interest: number }>(
    `SELECT refunds.status = 'waiting' AS waiting,
       COALESCE(refunds.cents, payments.charged_cents, orders.total_cents) AS cents,
       kept_shipping_cents AS shipping, kept_return_cents AS back,
       CASE WHEN refunds.cents IS NULL THEN 0 ELSE COALESCE(payments.charged_cents - orders.total_cents, 0) END AS interest
     FROM refunds JOIN payments ON payments.id = refunds.payment_id JOIN orders ON orders.id = payments.order_id
     WHERE orders.id = $1 AND payments.id = COALESCE(orders.paid_by, payments.id)`,
    [id],
  );
  const parcels = await queries.query<{ service: string; tracking: string; provider: string }>(
    `SELECT service, tracking, provider FROM shipments
     WHERE order_id = $1 AND status IN ('posted', 'delivered', 'undelivered')`,
    [id],
  );
  const parcel = parcels.rows[0];
  const card = tries.rows.find(({ method }) => method === "card");
  const checking = card?.status === "creating" || card?.status === "open";
  const order: Order = {
    number: row.number,
    test: row.test,
    status: row.status,
    stage: row.stage,
    name: row.name,
    email: row.email,
    items: items.rows,
    itemsCents: row.items_cents,
    shippingCents: row.shipping_cents,
    totalCents: row.total_cents,
    shipping: { name: row.shipping_name, days: row.shipping_days },
    pickup: row.pickup,
    address: row.pickup
      ? []
      : [
          [row.street, row.street_number, row.complement].filter(Boolean).join(", "),
          row.district,
          `${row.city}, ${row.state}`,
          `CEP ${formatCep(row.cep)}`,
        ],
    tracking: row.status === "paid" && parcel ? shipmentOf(parcel, row.test) : null,
    canCancel: row.status === "awaiting_payment" ? !checking : row.can_cancel,
    canWithdraw: row.status === "paid" && !row.can_cancel && !row.gave_up_at && row.in_period,
    withdrawUntil: row.withdraw_until,
    withdrawalAskedAt: row.gave_up_at?.toISOString() ?? null,
    refund:
      row.status === "canceled" && refunds.rows[0]
        ? {
            state: refunds.rows.some(({ waiting }) => waiting) ? "waiting" : "done",
            cents: refunds.rows.reduce((sum, { cents }) => sum + cents, 0),
            kept: { shippingCents: refunds.rows[0].shipping, returnCents: refunds.rows[0].back, interestCents: refunds.rows[0].interest },
          }
        : null,
    payment: tries.rows[0]?.method ?? null,
    card: card ? cardOf(card) : null,
    pix: row.status === "awaiting_payment" ? (pix.rows[0] ?? null) : null,
  };
  return { order, whatsapp: formatWhatsapp(row.whatsapp), key: row.access_key };
}

export const orderLink = (store: Store, { number, key }: OrderAccess) => `${store.siteUrl}/pedidos/${number}#${key}`;

/** The id of the order, only for whoever has its key. */
export async function openOrder(queries: Queries, number: string, key: string) {
  if (!/^\d{1,9}$/.test(number)) throw new Refusal("not_found");
  const { rows } = await queries.query<{ id: string; key: string }>(
    "SELECT id, access_key AS key FROM orders WHERE number = $1",
    [Number(number)],
  );
  const digest = (text: string) => createHash("sha256").update(text).digest();
  if (!rows[0] || !timingSafeEqual(digest(rows[0].key), digest(key))) throw new Refusal("not_found");
  return rows[0].id;
}

