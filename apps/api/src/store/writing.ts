import { type BoardCard, longestMessage, type MessageForm, messageChannels, messageKind, messageLink } from "@romantize/core";
import { Hono } from "hono";
import { Fields } from "../admin/fields.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { failure } from "../failure.ts";
import type { StaffEnv } from "../staff/routes.ts";
import { askFirst, goesByCrm, requestOf, type Writer } from "./crm-messages.ts";
import { type Block, compose } from "./emails.ts";
import { lastOf } from "./messages.ts";
import { queueEmail } from "./outbox.ts";
import { lockOrder, orderNumber } from "./progress.ts";
import { Refusal } from "./refusal.ts";
import { answer } from "./routes.ts";
import { isUuid } from "./sale.ts";
import type { Store } from "./store.ts";
import { readOrderCards } from "./team-orders.ts";
import { readSaleCards } from "./team-sales.ts";

/** After this an email about how a purchase is now would tell how it was. */
const goodForMs = 10 * 60_000;

const kinds: MessageForm["kind"][] = ["link", "pay", "expired", "pickup", "sent", "undelivered", "talk"];

function readForm(body: Record<string, unknown>): MessageForm {
  const fields = new Fields();
  const id = typeof body.id === "string" && isUuid(body.id) ? body.id.toLowerCase() : "";
  const kind = kinds.find((one) => one === body.kind);
  const channel = messageChannels.find((one) => one === body.channel);
  const despite = typeof body.despite === "string" ? body.despite.toLowerCase() : undefined;
  const text = typeof body.text === "string" ? body.text.replace(/\r\n?/g, "\n").trim() : "";
  if (!id) fields.refuse("id", "invalid");
  if (!text) fields.refuse("text", "required");
  if (text.length > longestMessage) fields.refuse("text", "too_long");
  if (!kind) fields.refuse("kind", "invalid");
  if (!channel) fields.refuse("channel", "invalid");
  if (!fields.valid || !kind || !channel) throw new Refusal("invalid", fields.problems);
  return { id, kind, channel, text, ...(despite && { despite }) };
}

/** The message as an email of the store. */
async function emailOf(queries: Queries, card: BoardCard, { kind, text }: MessageForm) {
  const link = messageLink(card, kind);
  const buttons = { pay: "Pagar o pedido", sent: "Acompanhar o pedido", link: "Abrir a compra" };
  const { company } = await readSettings(queries);
  const blocks: Block[] = [
    ...(card.test ? [{ text: "Compra de teste: nada foi cobrado e nada será enviado." }] : []),
    { text },
    ...(link ? [{ link: buttons[kind as keyof typeof buttons], url: link }] : []),
    ...(company.email ? [{ text: "Se precisar de ajuda, é só responder a este email." }] : []),
  ];
  const subject = card.kind === "sale" ? "Sua compra na Romantize" : `Seu pedido ${card.number} na Romantize`;
  return compose(`${card.test ? "[Teste] " : ""}${subject}`, blocks);
}

/**
 * Records a message about a purchase and, when it goes by email, queues it. Call it with the purchase locked. One
 * that no longer fits is refused before anything is sent, so the page opens WhatsApp only after this. Returns the id of
 * one that the CRM has to be asked for, once this is recorded.
 */
async function send(queries: Queries, author: Writer, store: Store, card: BoardCard, body: Record<string, unknown>) {
  const form = readForm(body);
  const { id, kind, channel } = form;
  const [orderId, saleId] = card.kind === "order" ? [card.id, null] : [null, card.id];
  const { rows } = await queries.query<{ same: boolean }>(
    "SELECT order_id IS NOT DISTINCT FROM $2 AND sale_id IS NOT DISTINCT FROM $3 AS same FROM purchase_messages WHERE id = $1",
    [id, orderId, saleId],
  );
  if (rows[0]) {
    if (!rows[0].same) throw new Refusal("invalid", { id: "invalid" });
    return null;
  }
  const recipient = channel === "email" ? card.email : card.whatsapp;
  if (!recipient || (channel === "crm" && !goesByCrm(store, card)) || (kind !== "talk" && kind !== messageKind(card))) throw new Refusal("not_now");
  await checkLast(queries, store, card, form.despite);
  await queries.query(
    `INSERT INTO purchase_messages (id, order_id, sale_id, kind, channel, recipient, user_id, crm_outcome, request, next_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $8::text IS NOT NULL THEN now() + interval '30 seconds' END)`,
    [id, orderId, saleId, kind, channel, recipient, author.id, ...(channel === "crm" ? ["asking", JSON.stringify(requestOf(card, form, author))] : [null, null])],
  );
  // The first try is by whoever clicked. If it stops half way, the job asks from what is recorded here.
  if (channel === "crm") return id;
  if (channel === "whatsapp") return null;
  const soon = Date.now() + goodForMs;
  const until = kind === "pay" && card.kind === "order" ? Math.min(soon, Date.parse(card.expiresAt)) : soon;
  await queueEmail(queries, `message:${id}`, recipient, card.test, await emailOf(queries, card, form), new Date(until));
  return null;
}

/**
 * Refuses another message while the last one, by the CRM, may still leave, and after that until the person says that
 * they looked at the conversation. Where the CRM is off nobody can look, so only the time counts.
 */
async function checkLast(queries: Queries, { crm }: Store, card: BoardCard, despite: string | undefined) {
  const last = await lastOf(queries, card);
  if (last?.holds) {
    if (!last.free || (crm && despite !== last.id)) throw new Refusal("message_unsure");
  } else if (despite && (last?.state === "sent" || last?.state === "waiting")) {
    // It left after all, or a colleague already wrote another.
    throw new Refusal("message_sent");
  }
}

export async function writeAboutOrder(store: Store, author: Writer, number: string, body: Record<string, unknown>) {
  const asked = await store.database.transaction(async (queries) => {
    const { id } = await lockOrder(queries, "number", orderNumber(number));
    const [card] = await readOrderCards(store, queries, "WHERE id = $1", [id]);
    return card ? send(queries, author, store, card, body) : null;
  });
  if (asked) await askFirst(store, asked);
}

export async function writeAboutSale(store: Store, author: Writer, id: string, body: Record<string, unknown>) {
  const asked = await store.database.transaction(async (queries) => {
    if (isUuid(id)) await queries.query("SELECT 1 FROM won_sales WHERE id = $1 FOR UPDATE", [id]);
    const [card] = isUuid(id) ? await readSaleCards(store, queries, "WHERE version > 0 AND id = $1", [id]) : [];
    if (!card) throw new Refusal("not_found");
    return send(queries, author, store, card, body);
  });
  if (asked) await askFirst(store, asked);
}

/** WhatsApp was opened, and nothing was sent. An email cannot be taken back. */
async function forgetMessage(store: Store, id: string) {
  const { rows } = isUuid(id)
    ? await store.database.query<{ channel: string }>("DELETE FROM purchase_messages WHERE id = $1 AND channel = 'whatsapp' RETURNING channel", [id])
    : { rows: [] };
  if (rows[0]) return {};
  const { rows: found } = isUuid(id) ? await store.database.query("SELECT 1 FROM purchase_messages WHERE id = $1", [id]) : { rows: [] };
  throw new Refusal(found[0] ? "not_now" : "not_found");
}

/** For `/api/admin/messages`, behind the panel's guard. */
export function messageRoutes(store: Store | null) {
  const routes = new Hono<StaffEnv>();
  if (!store) {
    routes.all("*", (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.delete("/:id", (c) => answer(c, () => forgetMessage(store, c.req.param("id"))));
  return routes;
}
