import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Fields } from "../admin/fields.ts";
import type { Database, Queries } from "../database.ts";
import { type Block, compose } from "../store/emails.ts";
import { queueEmail } from "../store/outbox.ts";
import type { Accounts, Customer } from "./auth.ts";
import { hashPassword, readEmail, readPassword } from "./customers.ts";
import { AccountRefusal } from "./refusal.ts";

type LinkKind = "confirm" | "reset";

const hash = (token: unknown) =>
  createHash("sha256")
    .update(typeof token === "string" ? token : "")
    .digest("hex");

/** Anyone can ask for these emails, and the ones of orders leave by the same service, which has its own limit. */
const daily = { each: 5, all: 50 };

const links: Record<LinkKind, { path: string; hours: number; subject: string; action: string; blocks: Block[] }> = {
  confirm: {
    path: "/conta/confirmar",
    hours: 48,
    subject: "Confirme o seu email",
    action: "Confirmar o email",
    blocks: [
      { text: "Este email foi usado para criar uma conta no site da Romantize. Confirme que ele é seu para ver na conta também as compras feitas sem ela." },
      { text: "O link vale por 48 horas e pede a senha da conta. Se não foi você, ignore este email." },
    ],
  },
  reset: {
    path: "/conta/nova-senha",
    hours: 1,
    subject: "Crie uma nova senha",
    action: "Criar nova senha",
    blocks: [
      { text: "Alguém pediu uma nova senha para a sua conta no site da Romantize. O link vale por 1 hora e funciona uma vez." },
      { text: "Se o email da conta ainda não foi confirmado, os endereços e os dados guardados nela serão apagados, por segurança. Os pedidos continuam." },
      { text: "Se não foi você, ignore este email: a senha continua a mesma." },
    ],
  },
};

/**
 * Writes the email with a new link. False when there were too many today, counted by address in the queue
 * itself, so that erasing the account does not start again. Nothing typed by anyone goes in it.
 */
export async function sendLink(
  { siteUrl, test }: Accounts,
  queries: Queries,
  { id, email }: Pick<Customer, "id" | "email">,
  kind: LinkKind,
) {
  // One at a time, so that the count is right.
  await queries.query("SELECT pg_advisory_xact_lock(20261223)");
  const { rows } = await queries.query<{ mine: number; all: number }>(
    `SELECT count(*) FILTER (WHERE recipient = $1)::integer AS mine, count(*)::integer AS all FROM outbox_emails
     WHERE key LIKE 'account-%' AND created_at > now() - interval '1 day'`,
    [email],
  );
  const { mine = 0, all = 0 } = rows[0] ?? {};
  if (all >= daily.all) console.error("no account email is written: too many today");
  if (mine >= daily.each || all >= daily.all) return false;

  const { path, hours, subject, action, blocks } = links[kind];
  const token = randomBytes(32).toString("base64url");
  await queries.query("DELETE FROM customer_links WHERE expires_at <= now()");
  await queries.query(
    `INSERT INTO customer_links (token_hash, customer_id, kind, expires_at)
     VALUES ($1, $2, $3, now() + $4 * interval '1 hour')`,
    [hash(token), id, kind, hours],
  );
  // After "#", so the token never reaches a server log.
  const url = `${siteUrl}${path}#${token}`;
  await queueEmail(
    queries,
    `account-${kind}:${randomUUID()}`,
    email,
    test,
    compose(subject, [{ title: subject }, ...blocks, { link: action, url }]),
  );
  return true;
}

/** Another link for whoever is signed in. */
export async function askConfirmation(accounts: Accounts, customer: Customer) {
  if (customer.confirmed) return;
  const sent = await accounts.database.transaction((queries) => sendLink(accounts, queries, customer, "confirm"));
  if (!sent) throw new AccountRefusal("too_many");
}

/** Takes a link opened inside the account it was made for: the mailbox and the password are of one person. */
export async function confirmEmail(database: Database, id: string, token: unknown) {
  const { rows } = await database.query(
    `UPDATE customers SET "emailVerified" = true, "updatedAt" = now()
     WHERE "id" = $1 AND EXISTS (SELECT 1 FROM customer_links
       WHERE token_hash = $2 AND customer_id = $1 AND kind = 'confirm' AND expires_at > now())
     RETURNING "id"`,
    [id, hash(token)],
  );
  if (rows.length === 0) throw new AccountRefusal("link_expired");
}

/** Says nothing about whether the email has an account. */
export async function sendRecovery(accounts: Accounts, value: unknown) {
  const fields = new Fields();
  const email = readEmail(fields, value);
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);
  await accounts.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ id: string }>(`SELECT "id" FROM customers WHERE "email" = $1`, [email]);
    if (rows[0]) await sendLink(accounts, queries, { id: rows[0].id, email }, "reset");
  });
}

/** Changes the password for whoever has the link, and so the mailbox. Every session ends. */
export async function resetPassword(accounts: Accounts, body: Record<string, unknown>) {
  const { database } = accounts;
  const open = "token_hash = $1 AND kind = 'reset' AND expires_at > now()";
  const token = hash(body.token);
  const { rows } = await database.query(`SELECT 1 FROM customer_links WHERE ${open}`, [token]);
  if (rows.length === 0) throw new AccountRefusal("link_expired");
  const fields = new Fields();
  const password = readPassword(fields, body.password);
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);
  const passwordHash = await hashPassword(accounts, password);

  const email = await database.transaction(async (queries) => {
    const used = await queries.query<{ id: string }>(
      `DELETE FROM customer_links WHERE ${open} RETURNING customer_id AS id`,
      [token],
    );
    const id = used.rows[0]?.id;
    if (!id) throw new AccountRefusal("link_expired");
    const customer = await queries.query<{ email: string; confirmed: boolean }>(
      `SELECT "email", "emailVerified" AS confirmed FROM customers WHERE "id" = $1 FOR UPDATE`,
      [id],
    );
    const { email = "", confirmed = false } = customer.rows[0] ?? {};
    if (!confirmed) await forgetStranger(queries, id);
    await queries.query(`UPDATE customers SET "emailVerified" = true, "updatedAt" = now() WHERE "id" = $1`, [id]);
    await queries.query(`UPDATE customer_logins SET "password" = $2, "updatedAt" = now() WHERE "userId" = $1`, [
      id,
      passwordHash,
    ]);
    await queries.query(`DELETE FROM customer_sessions WHERE "userId" = $1`, [id]);
    await queries.query("DELETE FROM customer_links WHERE customer_id = $1", [id]);
    return email;
  });
  return { email, password };
}

/**
 * Whoever made this account never showed that the email was theirs, so what they left does not go to the
 * owner of the mailbox. The orders made with this email come back by it.
 */
async function forgetStranger(queries: Queries, id: string) {
  await queries.query(
    `UPDATE customers SET "name" = split_part("email", '@', 1), whatsapp = '', cpf = '' WHERE "id" = $1`,
    [id],
  );
  await queries.query("DELETE FROM customer_addresses WHERE customer_id = $1", [id]);
  await queries.query("UPDATE orders SET customer_id = NULL WHERE customer_id = $1", [id]);
}
