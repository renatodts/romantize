import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Database } from "../database.ts";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

function readEmail(typed: string) {
  const address = typed.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error(`not an email: ${typed}`);
  return address;
}

/** Creates the one-time link of an email, valid for 48 hours. An earlier link stops working. */
export async function inviteStaff(database: Database, siteUrl: string, email: string) {
  const address = readEmail(email);
  const token = randomBytes(32).toString("base64url");
  await database.query(
    `INSERT INTO staff_invites (email, token_hash, expires_at) VALUES ($1, $2, now() + interval '48 hours')
     ON CONFLICT (email) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    [address, hash(token)],
  );
  // After "#", so the token never reaches a server log.
  return `${siteUrl}/admin/convite#${token}`;
}

interface Acceptance {
  token: string;
  name: string;
  password: string;
}

/**
 * Turns an invitation into a staff account that has only a password so far. For someone who already
 * had an account, the old password, second step and sessions end. Returns the email, or null when
 * the link does not work anymore.
 */
export async function acceptInvite(
  database: Database,
  hashPassword: (password: string) => Promise<string>,
  { token, name, password }: Acceptance,
) {
  const open = "token_hash = $1 AND expires_at > now()";
  const { rows } = await database.query(`SELECT 1 FROM staff_invites WHERE ${open}`, [hash(token)]);
  if (rows.length === 0) return null;
  const passwordHash = await hashPassword(password);

  return database.transaction(async (queries) => {
    const used = await queries.query<{ email: string }>(
      `DELETE FROM staff_invites WHERE ${open} RETURNING email`,
      [hash(token)],
    );
    const email = used.rows[0]?.email;
    if (!email) return null;
    const user = await queries.query<{ id: string }>(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "role") VALUES ($1, $2, $3, true, 'staff')
       ON CONFLICT ("email") DO UPDATE SET "name" = excluded."name", "emailVerified" = true, "role" = 'staff'
       RETURNING "id"`,
      [randomUUID(), name, email],
    );
    const id = user.rows[0]?.id as string;
    await endAccess(queries, id);
    await queries.query(
      `INSERT INTO "account" ("id", "accountId", "providerId", "userId", "password", "updatedAt")
       VALUES ($1, $2, 'credential', $2, $3, now())`,
      [randomUUID(), id, passwordHash],
    );
    return email;
  });
}

/** Closes the panel to someone at once. What they changed stays in the log with their name. */
export async function removeStaff(database: Database, email: string) {
  const address = email.trim().toLowerCase();
  return database.transaction(async (queries) => {
    const invite = await queries.query("DELETE FROM staff_invites WHERE email = $1 RETURNING email", [address]);
    const user = await queries.query<{ id: string }>(
      `UPDATE "user" SET "role" = NULL WHERE "email" = $1 AND "role" = 'staff' RETURNING "id"`,
      [address],
    );
    const id = user.rows[0]?.id;
    if (id) await endAccess(queries, id);
    return Boolean(id) || invite.rows.length > 0;
  });
}

/**
 * Gives an account another email, also the account of someone who left. The id, the password, the second step and the
 * sessions stay. False when no account has the first email.
 */
export async function changeStaffEmail(database: Database, from: string, to: string) {
  const [old, address] = [readEmail(from), readEmail(to)];
  if (old === address) throw new Error("the two emails are the same");
  return database.transaction(async (queries) => {
    const taken = await queries.query(`SELECT 1 FROM "user" WHERE "email" = $1`, [address]);
    if (taken.rows.length > 0) throw new Error(`${address} already has an account`);
    const user = await queries.query(`UPDATE "user" SET "email" = $2, "updatedAt" = now() WHERE "email" = $1 RETURNING "id"`, [
      old,
      address,
    ]);
    if (user.rows.length === 0) return false;
    // A link of the first email would open a second account, and one of the new email would take this one over.
    await queries.query("DELETE FROM staff_invites WHERE email IN ($1, $2)", [old, address]);
    return true;
  });
}

async function endAccess(queries: Pick<Database, "query">, userId: string) {
  await queries.query(`DELETE FROM "session" WHERE "userId" = $1`, [userId]);
  await queries.query(`DELETE FROM "account" WHERE "userId" = $1`, [userId]);
  await queries.query(`DELETE FROM "twoFactor" WHERE "userId" = $1`, [userId]);
  await queries.query(`UPDATE "user" SET "twoFactorEnabled" = false, "updatedAt" = now() WHERE "id" = $1`, [userId]);
}
