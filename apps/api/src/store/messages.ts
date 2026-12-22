import type { BoardCard, BoardTalk, MessageState, TeamMessage } from "@romantize/core";
import type { Queries } from "../database.ts";
import { goesByCrm, surelyOver } from "./crm-messages.ts";
import { isDone } from "./outbox.ts";
import type { Store } from "./store.ts";

/** SQL: how a message ended, from `purchase_messages` and its email in `outbox_emails`. */
const stateOf = `(CASE channel WHEN 'whatsapp' THEN 'sent'
  WHEN 'crm' THEN CASE WHEN crm_outcome IN ('asking', 'queued') THEN 'waiting' WHEN crm_outcome = 'silent' THEN 'unsure' ELSE crm_outcome END
  ELSE CASE outbox_emails.outcome WHEN 'sent' THEN 'sent' WHEN 'simulated' THEN 'sent'
    WHEN 'held_back' THEN 'held' WHEN 'given_up' THEN 'failed' WHEN 'dropped' THEN 'dropped' ELSE 'waiting' END END)`;

const fromMessages = "FROM purchase_messages LEFT JOIN outbox_emails ON outbox_emails.key = 'message:' || purchase_messages.id";

const isOver = isDone("message.id = purchase_messages.id");

/** SQL: whether one by the CRM may have left, or still leave, and what it is about is still to be done. */
const holds = `(channel = 'crm' AND crm_outcome IN ('asking', 'silent', 'queued', 'unsure') AND NOT ${isOver})`;

const freeAt = `(purchase_messages.created_at + ${surelyOver})`;

/** SQL: something of the last message about a purchase. `about` selects its messages. */
const ofLast = (about: string, what: string) =>
  `(SELECT ${what} ${fromMessages} WHERE ${about} ORDER BY purchase_messages.created_at DESC LIMIT 1)`;

/** SQL: when the last email about a purchase did not leave, if nothing was sent after it. */
export const lastFailed = (about: string) =>
  ofLast(about, `CASE WHEN channel = 'email' AND ${stateOf} = 'failed' THEN purchase_messages.created_at END`);

/** SQL: whether the last message about a purchase, by the CRM, did not leave or may not have. */
export const crmTrouble = (about: string) =>
  ofLast(about, `CASE WHEN channel = 'crm' AND ${stateOf} IN ('failed', 'unsure') AND NOT ${isOver} THEN ${stateOf} END`);

/** SQL: when the link of a sale last went to a telephone or an email that is still the one of its customer. */
export const linkSent = `(SELECT max(purchase_messages.created_at) ${fromMessages}
  WHERE sale_id = won_sales.id AND kind = 'link' AND ${stateOf} IN ('sent', 'waiting')
    AND purchase_messages.recipient = CASE channel WHEN 'email' THEN won_sales.email ELSE won_sales.whatsapp END)`;

/**
 * SQL: where the conversation of a purchase is: the one of who has its number, or else of the contact of its sale.
 * Null where the store does not write by the CRM.
 */
export function conversationOf({ crm, test }: Store, whatsapp: string, contactId: string) {
  // It goes into the text of the query, and no address has anything else in its host.
  if (!crm || !/^[\w.:-]+$/.test(crm.host)) return "NULL";
  const chosen = (which: string) =>
    `(SELECT conversation_url FROM contacts WHERE ${which} AND lower(split_part(conversation_url, '/', 3)) = '${crm.host}' AND contacts.test = ${test}
       AND deleted_at IS NULL AND erased_at IS NULL ORDER BY updated_at DESC, external_id LIMIT 1)`;
  return `COALESCE(${chosen(`contacts.whatsapp <> '' AND contacts.whatsapp = ${whatsapp}`)}, ${chosen(`external_id = ${contactId}`)})`;
}

/**
 * What a card says of the conversation with its customer. An address that is not of the CRM is not shown, and neither is
 * the one of a real person for a test.
 */
export function talkOf(store: Store, card: Pick<BoardCard, "test" | "whatsapp">, found: { conversation: string | null; trouble: BoardTalk["crmTrouble"] }): BoardTalk {
  const { conversation, trouble } = found;
  const isThere = conversation !== null && store.crm !== null && card.test === store.test && new URL(conversation).host === store.crm.host;
  return {
    whatsappBy: goesByCrm(store, card) ? "crm" : "app",
    conversationUrl: isThere ? conversation : null,
    crmTrouble: store.crm && trouble,
  };
}

const purchaseOf = (card: BoardCard) => (card.kind === "sale" ? [null, card.id] : [card.id, card.sale?.id ?? null]);

/** The last message about a purchase, for whoever is about to write another. */
export async function lastOf(queries: Queries, card: BoardCard) {
  const { rows } = await queries.query<{ id: string; state: MessageState; holds: boolean; free: boolean }>(
    `SELECT purchase_messages.id, ${stateOf} AS state, ${holds} AS holds, ${freeAt} <= now() AS free
     ${fromMessages} WHERE order_id = $1 OR sale_id = $2 ORDER BY purchase_messages.created_at DESC LIMIT 1`,
    purchaseOf(card),
  );
  return rows[0];
}

/** What the team wrote about a purchase, the newest first. */
export async function readMessages({ database: queries, crm }: Store, card: BoardCard) {
  const { rows } = await queries.query<Omit<TeamMessage, "at" | "freeAt"> & { at: Date; free_at: Date | null }>(
    `SELECT purchase_messages.id, kind, channel, ${stateOf} AS state, purchase_messages.created_at AS at,
       (SELECT "name" FROM "user" WHERE "id" = user_id) AS by, purchase_messages.problem, said, -- Where the CRM is off nobody can look at a conversation, so only the time counts.
       CASE WHEN ${holds} AND ($3 OR ${freeAt} > now()) THEN ${freeAt} END AS free_at
     ${fromMessages} WHERE order_id = $1 OR sale_id = $2 ORDER BY purchase_messages.created_at DESC LIMIT 100`,
    [...purchaseOf(card), crm !== null],
  );
  return rows.map(({ at, free_at, ...message }): TeamMessage => ({ ...message, at: at.toISOString(), freeAt: free_at?.toISOString() ?? null }));
}
