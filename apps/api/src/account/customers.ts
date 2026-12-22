import { randomUUID } from "node:crypto";
import { type Account, formatCpf, formatWhatsapp, passwordLength } from "@romantize/core";
import type { Context } from "hono";
import { Fields, parseEmail } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { forgetPerson } from "../integration/contacts.ts";
import { readPerson } from "../store/customer.ts";
import { type Accounts, changeLogin, isPassword, leave } from "./auth.ts";
import { listAddresses } from "./addresses.ts";
import { sendLink } from "./links.ts";
import { AccountRefusal } from "./refusal.ts";

/** The emails the login library takes. One that it refuses would make an account that nobody can enter. */
const loginEmail = /^(?!\.)(?!.*\.\.)[a-z0-9_'+\-.]*[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/;

export function readEmail(fields: Fields, value: unknown) {
  const email = fields.parsed("email", value, (text) => {
    const parsed = parseEmail(text);
    return parsed && loginEmail.test(parsed) ? parsed : null;
  });
  if (email === null) fields.refuse("email", "required");
  else if (email.length > 200) fields.refuse("email", "too_long");
  return email ?? "";
}

export function readPassword(fields: Fields, value: unknown) {
  const password = typeof value === "string" ? value : "";
  if (!password) fields.refuse("password", "required");
  else if (password.length < passwordLength.min) fields.refuse("password", "invalid");
  else if (password.length > passwordLength.max) fields.refuse("password", "too_long");
  return password;
}

export const hashPassword = async ({ auth }: Accounts, password: string) =>
  (await auth.$context).password.hash(password);

/** Creates the account, with an email that is not confirmed yet. */
export async function signUp(accounts: Accounts, body: Record<string, unknown>) {
  const fields = new Fields();
  const name = fields.text("name", body.name, { max: 120, required: true });
  const email = readEmail(fields, body.email);
  const password = readPassword(fields, body.password);
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);

  const hash = await hashPassword(accounts, password);
  await accounts.database.transaction(async (queries) => {
    const id = randomUUID();
    const { rows } = await queries.query(
      `INSERT INTO customers ("id", "name", "email") VALUES ($1, $2, $3) ON CONFLICT ("email") DO NOTHING RETURNING "id"`,
      [id, name, email],
    );
    if (rows.length === 0) throw new AccountRefusal("email_taken");
    await queries.query(
      `INSERT INTO customer_logins ("id", "accountId", "providerId", "userId", "password")
       VALUES ($1, $2, 'credential', $2, $3)`,
      [randomUUID(), id, hash],
    );
    // Without it, when too many were sent today, the account still exists and can ask for another.
    await sendLink(accounts, queries, { id, email }, "confirm");
  });
  return { email, password };
}

export async function readAccount({ database, test }: Pick<Accounts, "database" | "test">, id: string): Promise<Account> {
  const { rows } = await (database as Queries).query<Omit<Account, "test" | "addresses">>(
    `SELECT "name", "email", "emailVerified" AS confirmed, whatsapp, cpf FROM customers WHERE "id" = $1`,
    [id],
  );
  const row = rows[0];
  // Erased a moment ago, in another tab.
  if (!row) throw new AccountRefusal("signed_out");
  return {
    ...row,
    test,
    whatsapp: row.whatsapp && formatWhatsapp(row.whatsapp).replace("+55 ", ""),
    cpf: formatCpf(row.cpf),
    addresses: await listAddresses(database, id),
  };
}

const wrongPassword = () => new AccountRefusal("wrong_password", { current: "invalid" });
const asText = (value: unknown) => (typeof value === "string" ? value : "");

export async function changePassword(accounts: Accounts, c: Context, id: string, body: Record<string, unknown>) {
  const fields = new Fields();
  const password = readPassword(fields, body.password);
  if (!asText(body.current)) fields.refuse("current", "required");
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);
  if (!(await changeLogin(accounts, c, asText(body.current), password))) throw wrongPassword();
  await accounts.database.query("DELETE FROM customer_links WHERE customer_id = $1 AND kind = 'reset'", [id]);
}

/** Erases the account, all that is only in it, and what superbaileys told of its person. The orders stay, without the tie, and open by their links. */
export async function eraseAccount(accounts: Accounts, c: Context, id: string, body: Record<string, unknown>) {
  if (!(await isPassword(accounts, id, asText(body.current)))) throw wrongPassword();
  await accounts.database.transaction(async (queries) => {
    const { rows } = await queries.query<{ email: string; confirmed: boolean }>(
      `DELETE FROM customers WHERE "id" = $1 RETURNING "email", "emailVerified" AS confirmed`,
      [id],
    );
    // Without the confirmation, the email may be of somebody else.
    if (rows[0]?.confirmed) await forgetPerson(queries, rows[0].email, accounts.test);
  });
  await leave(accounts, c);
}

export async function changeDetails(queries: Queries, id: string, body: Record<string, unknown>) {
  const fields = new Fields();
  const { name, whatsapp, cpf } = readPerson(fields, body, false);
  if (!fields.valid) throw new AccountRefusal("invalid", fields.problems);
  await queries.query(
    `UPDATE customers SET "name" = $2, whatsapp = $3, cpf = $4, "updatedAt" = now() WHERE "id" = $1`,
    [id, name, whatsapp, cpf],
  );
}
