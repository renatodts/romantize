import type { Database, Queries } from "../database.ts";
import type { Email } from "./emails.ts";
import { gaveUp, stageOf } from "./orders.ts";
import { callService } from "./outside.ts";

export interface Message extends Email {
  /** The provider sends one email for each key, however many times it is asked. */
  key: string;
  to: string;
  /** The store's own address, where an answer is read. */
  replyTo: string;
}

export type Mailer = (message: Message) => Promise<void>;

export function resend(apiKey: string, from: string, base = "https://api.resend.com"): Mailer {
  return async ({ key, to, replyTo, subject, html, text }) => {
    await callService("Resend", `${base}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "idempotency-key": key },
      body: { from, to: [to], ...(replyTo ? { reply_to: replyTo } : {}), subject, html, text },
    });
  };
}

/**
 * Call it in the transaction of what the email tells, so neither exists without the other. After `until` it does not
 * leave any more.
 */
export async function queueEmail(queries: Queries, key: string, recipient: string, test: boolean, email: Email, until: Date | null = null) {
  await queries.query(
    `INSERT INTO outbox_emails (key, recipient, subject, html, text, test, send_until)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (key) DO NOTHING`,
    [key, recipient, email.subject, email.html, email.text, test, until],
  );
}

interface Waiting extends Email {
  id: string;
  recipient: string;
  reply_to: string;
  late: boolean;
  allowed: boolean;
  done: boolean;
}

/**
 * SQL: whether what the message `chosen` of the team asks for was done, or ended. It is looked at in each try, because
 * the payment may have come since it was written.
 */
export const isDone = (chosen: string) => `EXISTS (SELECT 1 FROM purchase_messages AS message LEFT JOIN orders ON orders.id = message.order_id
  LEFT JOIN won_sales ON won_sales.id = message.sale_id
  WHERE ${chosen} AND (won_sales.erased_at IS NOT NULL OR CASE message.kind
    WHEN 'link' THEN won_sales.order_id IS NOT NULL OR won_sales.lost_at IS NOT NULL
      -- The CRM says that it sent the link after this was asked of it.
      OR (message.channel = 'crm' AND won_sales.link_sent_to = won_sales.whatsapp AND won_sales.link_sent_at > message.created_at)
      OR EXISTS (SELECT 1 FROM orders AS made WHERE made.sale_id = won_sales.id AND made.status = 'awaiting_payment')
    WHEN 'pay' THEN orders.status <> 'awaiting_payment'
    WHEN 'expired' THEN orders.status <> 'expired'
    WHEN 'talk' THEN false
    ELSE ${gaveUp} OR ${stageOf} IS DISTINCT FROM CASE message.kind WHEN 'pickup' THEN 'preparing' ELSE message.kind END END))`;

/**
 * Sends the emails whose time has come, those of orders before those of accounts. A failure waits 1, 2, 4...
 * minutes, up to an hour.
 */
export async function sendEmails({ database, sendEmail, test }: { database: Database; sendEmail: Mailer | null; test: boolean }) {
  // A real email is never taken as sent. It waits for the credential.
  if (!sendEmail && !test) return;
  // Resend forgets a key after 24 hours. Before that, the same email can be sent again without a copy.
  const { rows } = await database.query<Waiting>(
    `UPDATE outbox_emails SET attempts = attempts + 1, first_attempt_at = COALESCE(first_attempt_at, now()),
       next_at = CASE WHEN send_until > now()
         THEN least(send_until, now() + least(60, power(2, least(attempts, 6))) * interval '1 minute')
         ELSE now() + least(60, power(2, least(attempts, 6))) * interval '1 minute' END
     WHERE id IN (
       SELECT id FROM outbox_emails WHERE outcome IS NULL AND next_at <= now()
       ORDER BY key LIKE 'account-%', next_at LIMIT 20 FOR UPDATE SKIP LOCKED)
     RETURNING id, recipient, subject, html, text, (SELECT email FROM store_settings) AS reply_to,
       first_attempt_at < now() - interval '23 hours' OR COALESCE(send_until <= now(), false) AS late, ${isDone("outbox_emails.key = 'message:' || message.id")} AS done,
       (NOT test OR lower(recipient) IN (
         SELECT lower(email) FROM store_settings UNION SELECT lower(email) FROM "user" WHERE role = 'staff')) AS allowed`,
  );
  for (const { id, recipient, reply_to: replyTo, late, allowed, done, ...email } of rows) {
    let outcome = "sent";
    if (done) outcome = "dropped";
    else if (!allowed) outcome = "held_back";
    else if (late) outcome = "given_up";
    else if (!sendEmail) outcome = "simulated";
    else {
      try {
        await sendEmail({ key: id, to: recipient, replyTo, ...email });
      } catch (error) {
        console.error(`email ${id} not sent:`, error instanceof Error ? error.message : "");
        continue;
      }
    }
    if (outcome === "given_up") console.error(`email ${id} given up: it did not leave in time`);
    // The email of an account has a link that opens it, so its text does not stay.
    await database.query(
      `UPDATE outbox_emails SET outcome = $2, done_at = now(),
         html = CASE WHEN key LIKE 'account-%' THEN '' ELSE html END,
         text = CASE WHEN key LIKE 'account-%' THEN '' ELSE text END
       WHERE id = $1`,
      [id, outcome],
    );
  }
}
