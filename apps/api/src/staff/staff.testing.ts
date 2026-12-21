import { createApi } from "../app.ts";
import { createTestDatabase } from "../pglite.testing.ts";
import { totp } from "../totp.testing.ts";
import { createAuth } from "./auth.ts";
import { inviteStaff } from "./invites.ts";

export const site = "https://panel.test";
export const password = "uma senha longa";

/** A browser at the panel's address: keeps cookies and sends its origin. */
export class Browser {
  readonly cookies = new Map<string, string>();
  api: ReturnType<typeof createApi>;
  headers: Record<string, string> = { host: "panel.test", origin: site };

  constructor(api: ReturnType<typeof createApi>) {
    this.api = api;
  }

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const raw = body instanceof Uint8Array;
    const response = await this.api.request(`/api${path}`, {
      method,
      headers: {
        ...this.headers,
        ...(raw ? {} : { "content-type": "application/json" }),
        cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        ...headers,
      },
      body: body === undefined ? undefined : raw ? new Uint8Array(body) : JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split("; ");
      const name = pair.slice(0, pair.indexOf("="));
      if (attributes.includes("Max-Age=0")) this.cookies.delete(name);
      else this.cookies.set(name, pair.slice(name.length + 1));
    }
    return response;
  }

  get = (path: string) => this.send("GET", path);
  post = (path: string, body: unknown = {}) => this.send("POST", path, body);
  put = (path: string, body: unknown) => this.send("PUT", path, body);
}

export async function createTestPanel(limitAttempts = false) {
  const { database, pool } = await createTestDatabase();
  const settings = { siteUrl: site, secret: "k3Jd9".repeat(8) };
  const auth = createAuth(pool as never, settings, limitAttempts);
  const api = createApi(database, { staff: { auth, siteUrl: site } });

  const invite = async (email: string) => (await inviteStaff(database, site, email)).split("#")[1] ?? "";

  /** Goes through the invitation and the second step, as a new member does. */
  async function join(email: string, name = "Ana") {
    const browser = new Browser(api);
    await browser.post("/staff-invite", { token: await invite(email), name, password });
    await browser.post("/auth/sign-in/email", { email, password });
    const setup = (await (await browser.post("/auth/two-factor/enable", { password })).json()) as {
      totpURI: string;
      backupCodes: string[];
    };
    const key = new URL(setup.totpURI).searchParams.get("secret") ?? "";
    await browser.post("/auth/two-factor/verify-totp", { code: totp(key) });
    return { browser, key, backupCodes: setup.backupCodes };
  }

  return { database, api, invite, join };
}

export async function errorOf(response: Response) {
  const body = (await response.json()) as { error?: { code: string; fields?: Record<string, string> } };
  return `${response.status} ${body.error?.code}`;
}
