import { type CardForm, cardTypes, mostInstallments, type Order, type OrderStatus } from "@romantize/core";
import { Fields } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { type Payer, wasRefused } from "./gateways.ts";
import { openOrder, readOrder } from "./orders.ts";
import { logged } from "./outside.ts";
import { endPix, recordAnswer } from "./payments.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { refuseOver } from "./sales.ts";
import type { Store } from "./store.ts";

/** Enough for a typing mistake, and too few for someone who tries stolen cards. */
const mostRefused = 5;

function readCard(body: Record<string, unknown>): CardForm {
  const fields = new Fields();
  const { token, method, type, installments } = body;
  // Only digits would be the number of a card, which must never come here.
  const isToken = typeof token === "string" && /^[\w-]{8,200}$/.test(token) && !/^[\d_-]+$/.test(token);
  if (!isToken) fields.refuse("token", "invalid");
  if (typeof method !== "string" || !/^[a-z]\w{1,29}$/.test(method)) fields.refuse("method", "invalid");
  const known = cardTypes.find((option) => option === type);
  if (!known) fields.refuse("type", "invalid");
  const times = Number.isInteger(installments) ? Number(installments) : 0;
  if (times < 1 || times > mostInstallments) fields.refuse("installments", "invalid");
  if (!fields.valid || !known) throw new Refusal("invalid", fields.problems);
  return { token: String(token), method: String(method), type: known, installments: times };
}

/**
 * Charges a card once. When the answer is lost the charge is never sent again, only looked for: a second
 * one could charge twice. The token is passed on and not kept.
 */
export async function chargeCard(store: Store, number: string, key: string, body: Record<string, unknown>): Promise<Order> {
  const orderId = await openOrder(store.database, number, key);
  const card = readCard(body);
  if (!store.cards) throw new Refusal("unavailable");
  const gateway = await store.gateway().catch(unavailable);
  if ((await refusedCards(store.database, orderId)) >= mostRefused) throw new Refusal("too_many_cards");
  await endPix(store, orderId);

  const charge = await store.database.transaction(async (queries) => {
    const { rows } = await queries.query<Payer & { status: OrderStatus; over: boolean; total_cents: number; test: boolean }>(
      "SELECT status, expires_at <= now() AS over, total_cents, test, name, email, cpf FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );
    const order = rows[0];
    const { rows: open } = await queries.query<{ method: string }>(
      "SELECT method FROM payments WHERE order_id = $1 AND status IN ('creating', 'open')",
      [orderId],
    );
    const current = open[0];
    // Paid meanwhile, or the same card sent twice. The order says how it is.
    if (order?.status === "paid" || current?.method === "card") return null;
    if (order?.status !== "awaiting_payment" || order.over) throw new Refusal("not_awaiting");
    await refuseOver(queries, orderId);
    if (order.test !== store.test) throw new Refusal("unavailable");
    // A Pix asked for just now, after the last one ended.
    if (current) throw new Refusal("unavailable");
    if ((await refusedCards(queries, orderId)) >= mostRefused) throw new Refusal("too_many_cards");
    const made = await queries.query<{ id: string; key: string }>(
      `INSERT INTO payments (order_id, provider, method, installments, checked_at) VALUES ($1, $2, 'card', $3, now())
       RETURNING id, idempotency_key AS key`,
      [orderId, gateway.name, card.installments],
    );
    return { id: made.rows[0]?.id ?? "", key: made.rows[0]?.key ?? "", cents: order.total_cents, payer: { name: order.name, email: order.email, cpf: order.cpf } };
  });

  if (charge) {
    const { id, key: chargeKey, cents, payer } = charge;
    const payment = { id, order_id: orderId, method: "card" as const, total_cents: cents };
    try {
      const answer = await gateway.chargeCard({ ...card, reference: id, cents, key: chargeKey, payer });
      await recordAnswer(store, payment, answer);
    } catch (error) {
      logged(error);
      if (wasRefused(error)) {
        await store.database.query(
          "UPDATE payments SET status = 'closed', problem = 'refused' WHERE id = $1 AND status = 'creating'",
          [id],
        );
      }
    }
  }
  return (await readOrder(store.database, orderId)).order;
}

async function refusedCards(queries: Queries, orderId: string) {
  const { rows } = await queries.query<{ count: number }>(
    "SELECT count(*)::integer AS count FROM payments WHERE order_id = $1 AND method = 'card' AND problem IS NOT NULL",
    [orderId],
  );
  return rows[0]?.count ?? 0;
}
