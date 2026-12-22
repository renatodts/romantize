import { type BoardCard, type MessageForm, type MessageKind, messageLink, wholeText } from "@romantize/core";
import type { Author } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { isDone } from "./outbox.ts";
import { codeOf } from "./outside.ts";
import type { CrmAnswer, Store } from "./store.ts";

/**
 * What is known of a message that the CRM was asked for. Each one is worth more than those before it, so an answer that
 * comes late never undoes a newer one.
 */
const outcomes = ["asking", "silent", "queued", "unsure", "failed", "sent"] as const;
type Outcome = (typeof outcomes)[number];

/** The ones after which the CRM is not asked again. */
const isEnd = (outcome: Outcome) => outcomes.indexOf(outcome) >= outcomes.indexOf("unsure");

/** How something ended, as the CRM tells it. */
export interface Ending {
  outcome: Outcome;
  problem?: string;
  said?: string;
}

/** The CRM refuses a request 10 minutes after the click. */
const deadline = "interval '10 minutes'";
/** SQL: after this it surely can no longer leave. The clocks of the two systems may be up to 5 minutes apart. */
export const surelyOver = "interval '16 minutes'";

const purposes: Record<MessageKind, string> = {
  link: "sale_link",
  pay: "payment_reminder",
  pickup: "pickup",
  sent: "tracking",
  undelivered: "undelivered",
  expired: "other",
  talk: "other",
};

/** Whether the messages of a purchase leave by the CRM. One of a test never leaves by the CRM of the real store. */
export const goesByCrm = ({ crm, test }: Store, card: Pick<BoardCard, "test" | "whatsapp">) =>
  crm !== null && card.whatsapp !== "" && card.test === test;

/** Someone of the team, whose name goes with what they write. */
export interface Writer extends Author {
  name: string;
}

/** What the CRM is asked. The same for every try, so it is kept and not made again. */
export function requestOf(card: BoardCard, { id, kind, text }: MessageForm, author: Writer) {
  return {
    requestId: id,
    // Never with the id of a contact: the CRM would then prefer the number it has now to the one on the button.
    contact: { id: null, name: card.name || null, whatsapp: card.whatsapp },
    text: wholeText(text, messageLink(card, kind)),
    purpose: purposes[kind],
    saleId: card.kind === "sale" ? card.externalId : (card.sale?.externalId ?? null),
    orderNumber: card.kind === "order" ? card.number : null,
    requestedBy: author.name,
    requestedById: author.id.slice(0, 100),
  };
}

const text = (value: unknown, most: number) => (typeof value === "string" ? value.replaceAll("\0", "").trim().slice(0, most) : "");

const failedWith = (error: unknown): Ending => (error === "unknown" ? { outcome: "unsure" } : { outcome: "failed", problem: codeOf(error) });

/**
 * What an answer says of a message. In another try only the CRM telling how the message is, or refusing it, says
 * something: what happened to the first one is not known by an error of now.
 */
export function endingOf({ status, body }: CrmAnswer, again: boolean): Ending {
  if (status === 200) {
    const how = body?.status;
    if (how === "sent" || how === "queued") return { outcome: how };
    if (how === "failed") return failedWith(body?.error);
  }
  if (status === 422) return { outcome: "failed", problem: codeOf(body?.error), said: text(body?.message, 300) };
  if (again || status === 0 || (status >= 500 && status !== 503)) return { outcome: "silent" };
  const others: Record<number, string> = { 200: "not_ready", 429: "busy", 503: codeOf(body?.error) || "unavailable" };
  return { outcome: "failed", problem: others[status] ?? `status_${status}` };
}

/** Records how a message is, unless something that is worth as much is already known. */
async function settle(queries: Queries, id: string, { outcome, problem = "", said = "" }: Ending) {
  const { rows } = await queries.query(
    `UPDATE purchase_messages SET crm_outcome = $2, problem = $3, said = $4,
       request = CASE WHEN $5 THEN NULL ELSE request END, next_at = CASE WHEN $5 THEN NULL ELSE next_at END
     WHERE id = $1 AND channel = 'crm' AND array_position($6::text[], crm_outcome) < array_position($6::text[], $2) RETURNING 1`,
    [id, outcome, problem, said, isEnd(outcome), outcomes],
  );
  return rows.length > 0;
}

/** What is wrong with a 200, for "Integração". */
function wrong(body: CrmAnswer["body"]) {
  const how = body?.status;
  if (how === "sent" || how === "queued") return "";
  return how === "failed" ? codeOf(body?.error) || "não saiu" : "sem o estado da mensagem";
}

interface Asked {
  id: string;
  at: Date;
  request: object;
}

async function ask({ database, crm }: Store, { id, at, request }: Asked, again: boolean) {
  if (!crm) return true;
  const answer = await crm.ask({ type: "message.requested", id, at, data: request, wrong });
  await settle(database, id, endingOf(answer, again));
  return answer.status !== 0;
}

/** Asks for a message that was just recorded. Never inside a transaction. */
export async function askFirst(store: Store, id: string) {
  const { rows } = await store.database.query<Asked>(
    "SELECT id, created_at AS at, request FROM purchase_messages WHERE id = $1 AND crm_outcome = 'asking' AND request IS NOT NULL",
    [id],
  );
  if (rows[0]) await ask(store, rows[0], false);
}

/** `message.changed`. False when it was known, or when the store asked for no such message. */
export const changeMessage = ({ database }: Store, { requestId, status, error }: { requestId: string; status: "sent" | "failed"; error: string }) =>
  settle(database, requestId, status === "sent" ? { outcome: "sent" } : failedWith(error));

const mostInARound = 20;

/**
 * Asks again about the messages that have no end: 30 seconds after the click, 1, 2, 4... minutes, up to an hour, for a
 * day. One that may not have arrived is only asked while it can still be sent. False when the CRM was silent.
 */
export async function askAgain(store: Store, until: number) {
  await giveUp(store);
  if (!store.crm) return true;
  for (let count = 0; count < mostInARound && Date.now() < until; count++) {
    const { rows } = await store.database.query<Asked & { fits: boolean }>(
      `UPDATE purchase_messages SET attempts = attempts + 1,
         next_at = CASE WHEN ${mayAsk} THEN now() + least(3600, 30 * power(2, attempts)) * interval '1 second' ELSE created_at + ${surelyOver} END
       WHERE id = (SELECT id FROM purchase_messages WHERE next_at <= now() ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id, created_at AS at, request, ${mayAsk} AS fits`,
    );
    const due = rows[0];
    if (!due) return true;
    if (due.fits && !(await ask(store, due, true))) return false;
  }
  return true;
}

/**
 * SQL: whether asking does no harm: the CRM has it, or it can no longer be sent, or what it says is still true.
 */
const mayAsk = `(crm_outcome = 'queued' OR created_at <= now() - ${surelyOver}
  OR (created_at > now() - ${deadline} AND NOT ${isDone("message.id = purchase_messages.id")}
    AND NOT (kind = 'pay' AND EXISTS (SELECT 1 FROM orders WHERE orders.id = purchase_messages.order_id AND expires_at <= now()))))`;

/** Nobody will tell how these ended: after a day, or because the store no longer asks, or no longer has what it asked. */
const giveUp = ({ database, crm }: Store) =>
  database.query(
    `UPDATE purchase_messages SET crm_outcome = 'unsure', request = NULL, next_at = NULL
     WHERE crm_outcome IN ('asking', 'silent', 'queued')
       AND (created_at < now() - interval '1 day' OR (created_at < now() - ${surelyOver} AND ($1 OR request IS NULL)))`,
    [crm === null],
  );
