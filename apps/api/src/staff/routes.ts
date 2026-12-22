import { passwordLength } from "@romantize/core";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import type { Database } from "../database.ts";
import { failure } from "../failure.ts";
import type { Auth } from "./auth.ts";
import { acceptInvite } from "./invites.ts";

export interface Staff {
  auth: Auth;
  siteUrl: string;
}

export interface StaffEnv {
  Variables: { staff: { id: string; name: string; email: string } };
}

/** The login paths that exist, with the only fields each one passes on. */
const loginPaths: Record<string, string[]> = {
  "/sign-in/email": ["email", "password"],
  "/sign-out": [],
  "/two-factor/enable": ["password"],
  "/two-factor/verify-totp": ["code"],
  "/two-factor/verify-backup-code": ["code"],
};

/** Refuses any address but the panel's own, where the connection is encrypted. */
export function onlyAt(siteUrl: string): MiddlewareHandler {
  const { host, protocol } = new URL(siteUrl);
  return async (c, next) => {
    const plain = protocol === "https:" && c.req.header("x-forwarded-proto") === "http";
    if (c.req.header("host") !== host || plain) return c.json(failure("wrong_address"), 421);
    c.header("Cache-Control", "no-store");
    // A page of another site can make the browser send a request, but not hide where it came from.
    const changes = c.req.method !== "GET" && c.req.method !== "HEAD";
    if (changes && c.req.header("origin") !== siteUrl) return c.json(failure("wrong_origin"), 403);
    return next();
  };
}

/** Lets only the team through, in a session that a code opened. */
export function onlyStaff({ auth }: Staff): MiddlewareHandler<StaffEnv> {
  return async (c, next) => {
    const current = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!current) return c.json(failure("signed_out"), 401);
    const { user, session } = current;
    if (user.role !== "staff") return c.json(failure("not_staff"), 403);
    if (!user.twoFactorEnabled) return c.json(failure("second_step_setup_required"), 403);
    if (session.secondStep !== true) return c.json(failure("second_step_required"), 403);
    c.set("staff", { id: user.id, name: user.name, email: user.email });
    return next();
  };
}

export function loginRoutes({ auth }: Staff, database: Database) {
  const routes = new Hono();

  for (const [path, fields] of Object.entries(loginPaths)) {
    routes.post(`/auth${path}`, async (c) => {
      const body = await jsonBody(c);
      const passed = Object.fromEntries(fields.map((field) => [field, body[field]]));
      if (path === "/two-factor/enable") passed.method = "totp";

      let settingUp: string | undefined;
      if (path.startsWith("/two-factor/verify-")) {
        const current = await auth.api.getSession({ headers: c.req.raw.headers });
        // Inside a session the login library does not limit tries, so a code only counts right after
        // the password, or while the second step is being set up.
        if (current?.user.twoFactorEnabled) return c.json(failure("second_step_required"), 403);
        settingUp = current?.user.id;
      }

      const headers = new Headers(c.req.raw.headers);
      headers.delete("content-length");
      headers.set("content-type", "application/json");
      const response = await auth.handler(
        new Request(c.req.raw.url, { method: "POST", headers, body: JSON.stringify(passed) }),
      );
      if (settingUp && response.ok) {
        await database.query(`DELETE FROM "session" WHERE "userId" = $1 AND "secondStep" IS NOT TRUE`, [
          settingUp,
        ]);
      }
      return response;
    });
  }

  routes.post("/staff-invite", async (c) => {
    const body = await jsonBody(c);
    const text = (value: unknown) => (typeof value === "string" ? value : "");
    const token = text(body.token);
    const name = text(body.name).trim();
    const password = text(body.password);
    const fields: Record<string, string> = {};
    if (!name || name.length > 80) fields.name = "invalid";
    if (password.length < passwordLength.min || password.length > passwordLength.max) fields.password = "invalid";
    if (Object.keys(fields).length > 0) return c.json(failure("invalid", { fields }), 400);

    const { password: hasher } = await auth.$context;
    const email = await acceptInvite(database, hasher.hash, { token, name, password });
    return email ? c.json({ email }) : c.json(failure("invite_expired"), 410);
  });

  return routes;
}

export async function jsonBody(c: Context): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await c.req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
