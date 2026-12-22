import type { TeamMessage } from "@romantize/core";
import type { Queries } from "../database.ts";

/** SQL: how a message ended, from `purchase_messages` and its email in `outbox_emails`. */
const stateOf = `(CASE WHEN channel = 'whatsapp' THEN 'sent' ELSE CASE outcome WHEN 'sent' THEN 'sent' WHEN 'simulated' THEN 'sent'
  WHEN 'held_back' THEN 'held' WHEN 'given_up' THEN 'failed' WHEN 'dropped' THEN 'dropped' ELSE 'waiting' END END)`;

const fromMessages = "FROM purchase_messages LEFT JOIN outbox_emails ON outbox_emails.key = 'message:' || purchase_messages.id";

/** SQL: when the last email about a purchase did not leave, if nothing was sent after it. `about` selects its messages. */
export const lastFailed = (about: string) =>
  `(SELECT CASE WHEN state = 'failed' THEN at END FROM (SELECT ${stateOf} AS state, purchase_messages.created_at AS at
    ${fromMessages} WHERE ${about} ORDER BY purchase_messages.created_at DESC LIMIT 1) AS latest)`;

/** SQL: when the link of a sale last went to a telephone or an email that is still the one of its customer. */
export const linkSent = `(SELECT max(purchase_messages.created_at) ${fromMessages}
  WHERE sale_id = won_sales.id AND kind = 'link' AND ${stateOf} IN ('sent', 'waiting')
    AND purchase_messages.recipient = CASE channel WHEN 'whatsapp' THEN won_sales.whatsapp ELSE won_sales.email END)`;

/** What the team wrote about a purchase, the newest first. */
export async function readMessages(queries: Queries, { orderId = null, saleId = null }: { orderId?: string | null; saleId?: string | null }) {
  const { rows } = await queries.query<Omit<TeamMessage, "at"> & { at: Date }>(
    `SELECT purchase_messages.id, kind, channel, ${stateOf} AS state, purchase_messages.created_at AS at,
       (SELECT "name" FROM "user" WHERE "id" = user_id) AS by
     ${fromMessages} WHERE order_id = $1 OR sale_id = $2 ORDER BY purchase_messages.created_at DESC LIMIT 100`,
    [orderId, saleId],
  );
  return rows.map(({ at, ...message }): TeamMessage => ({ ...message, at: at.toISOString() }));
}
