import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import type { Context } from "hono";
import type { Pool } from "pg";
import type { Database } from "../database.ts";
import type { PanelSettings } from "../staff/auth.ts";

export interface Accounts {
  auth: CustomerAuth;
  database: Database;
  siteUrl: string;
  /** In the test store, emails only reach the team. */
  test: boolean;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  confirmed: boolean;
}

/** The login of customers. It shares nothing with the team's: other tables, another cookie, another secret. */
function createCustomerAuth(pool: Pool, { siteUrl, secret }: PanelSettings) {
  return betterAuth({
    appName: "Romantize",
    baseURL: siteUrl,
    basePath: "/api/account",
    secret: createHmac("sha256", secret).update("customers").digest("base64url"),
    database: pool,
    telemetry: { enabled: false },
    // A wrong password is not news.
    logger: { level: "error" },
    emailAndPassword: { enabled: true, disableSignUp: true },
    // `routes.ts` has the limits.
    rateLimit: { enabled: false },
    advanced: { cookiePrefix: "romantize-account", ipAddress: { ipAddressHeaders: ["x-forwarded-for"] } },
    user: { modelName: "customers" },
    session: { modelName: "customer_sessions", expiresIn: 30 * 24 * 60 * 60 },
    account: { modelName: "customer_logins" },
  });
}

type CustomerAuth = ReturnType<typeof createCustomerAuth>;

export function createAccounts(
  pool: Pool,
  settings: PanelSettings,
  { database, test }: Pick<Accounts, "database" | "test">,
): Accounts {
  return { auth: createCustomerAuth(pool, settings), database, siteUrl: settings.siteUrl, test };
}

/** Passes the login's cookies on to the browser. */
function giveCookies(c: Context, headers: Headers) {
  for (const cookie of headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
}

/** Who is signed in. The browser gets the renewed cookie, so that the session lasts from the last visit. */
export async function customerOf({ auth, siteUrl }: Accounts, c: Context): Promise<Customer | null> {
  // A page of another site cannot act for the customer, not even through the order's own address.
  if (c.req.method !== "GET" && c.req.header("origin") !== siteUrl) return null;
  const { response, headers } = await auth.api.getSession({ headers: c.req.raw.headers, returnHeaders: true });
  giveCookies(c, headers);
  if (!response) return null;
  const { id, name, email, emailVerified } = response.user;
  return { id, name, email, confirmed: emailVerified };
}

/** Opens a session. False when the email or the password is wrong. */
export async function enter({ auth, database }: Accounts, c: Context, email: string, password: string) {
  const response = await auth.api.signInEmail({
    body: { email, password },
    headers: c.req.raw.headers,
    asResponse: true,
  });
  if (response.status >= 500) throw new Error("the login failed");
  if (!response.ok) return false;
  giveCookies(c, response.headers);
  await database.query(`DELETE FROM customer_sessions WHERE "expiresAt" <= now()`);
  return true;
}

/** Changes the password and ends every other session. This one goes on, with a new cookie. False when it is wrong. */
export async function changeLogin({ auth }: Accounts, c: Context, currentPassword: string, newPassword: string) {
  const response = await auth.api.changePassword({
    body: { currentPassword, newPassword, revokeOtherSessions: true },
    headers: c.req.raw.headers,
    asResponse: true,
  });
  if (response.status === 400) return false;
  if (!response.ok) throw new Error("the password was not changed");
  giveCookies(c, response.headers);
  return true;
}

export async function isPassword({ auth, database }: Accounts, id: string, password: string) {
  const { rows } = await database.query<{ hash: string }>(
    `SELECT "password" AS hash FROM customer_logins WHERE "userId" = $1`,
    [id],
  );
  const hash = rows[0]?.hash;
  return Boolean(hash && (await (await auth.$context).password.verify({ hash, password })));
}

export async function leave({ auth }: Accounts, c: Context) {
  giveCookies(c, (await auth.api.signOut({ headers: c.req.raw.headers, asResponse: true })).headers);
}
