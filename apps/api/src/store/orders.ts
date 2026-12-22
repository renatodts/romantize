import { createHash, timingSafeEqual } from "node:crypto";
import { formatCep, formatWhatsapp, type Order, type OrderAccess, type OrderCard, type OrderStatus } from "@romantize/core";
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
  /** Paid few enough days ago to be called off on its page. */
  recent: boolean;
  pickup: boolean;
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

/** SQL: whether a paid order can still be canceled by its customer, without anyone of the team. */
export const isRecent = "COALESCE(orders.paid_at > now() - interval '7 days', false)";

/** The order as its page and its emails show it. */
export async function readOrder(queries: Queries, id: string) {
  const { rows } = await queries.query<OrderRow>(`SELECT *, ${isRecent} AS recent FROM orders WHERE id = $1`, [id]);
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
  const refunds = await queries.query<{ waiting: boolean; cents: number }>(
    `SELECT refunds.status = 'waiting' AS waiting, COALESCE(payments.charged_cents, orders.total_cents) AS cents
     FROM refunds JOIN payments ON payments.id = refunds.payment_id JOIN orders ON orders.id = payments.order_id
     WHERE orders.id = $1 AND payments.id = COALESCE(orders.paid_by, payments.id)`,
    [id],
  );
  const card = tries.rows.find(({ method }) => method === "card");
  const checking = card?.status === "creating" || card?.status === "open";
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
    pickup: row.pickup,
    address: row.pickup
      ? []
      : [
          [row.street, row.street_number, row.complement].filter(Boolean).join(", "),
          row.district,
          `${row.city}, ${row.state}`,
          `CEP ${formatCep(row.cep)}`,
        ],
    canCancel: row.status === "awaiting_payment" ? !checking : row.status === "paid" && row.recent,
    refund:
      row.status === "canceled" && refunds.rows[0]
        ? {
            state: refunds.rows.some(({ waiting }) => waiting) ? "waiting" : "done",
            cents: refunds.rows.reduce((sum, { cents }) => sum + cents, 0),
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

