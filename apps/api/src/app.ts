import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { accountRoutes, type Accounts } from "./account/routes.ts";
import { adminRoutes } from "./admin/routes.ts";
import { readCatalog, readPhoto } from "./catalog.ts";
import { type Database, insertNatalContact } from "./database.ts";
import { failure } from "./failure.ts";
import { parseNatalContact } from "./natal-contact.ts";
import { storeRoutes } from "./store/routes.ts";
import type { Store } from "./store/store.ts";
import { loginRoutes, onlyAt, type Staff } from "./staff/routes.ts";

/** Store routes that exist only as an address. They read and write nothing. */
const placeholders: [method: string, path: string][] = [
  ["ALL", "/auth/*"],
  ["POST", "/webhooks/melhor-envio"],
];

interface Options {
  /** The commit that is running. */
  version?: string;
  /** Null turns the panel off, and nothing else. */
  staff?: Staff | null;
  /** Null keeps the site without online sales. */
  store?: Store | null;
  /** Null leaves only purchases without an account. */
  accounts?: Accounts | null;
}

export function createApi(database: Database, { version = "dev", staff = null, store = null, accounts = null }: Options = {}) {
  const api = new Hono().basePath("/api");

  api.get("/health", (c) => c.json({ status: "ok", version }));

  api.get("/catalog", async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await readCatalog(database, store, accounts !== null));
  });

  api.get("/photos/:id{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}}", async (c) => {
    const data = await readPhoto(database, c.req.param("id"));
    if (!data) return c.json(failure("not_found"), 404);
    // A new photo gets a new address, so this one never changes.
    return c.body(new Uint8Array(data), 200, {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
  });

  api.post("/natal-contact", async (c) => {
    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json({ ok: false }, 400);
    }

    const contact = parseNatalContact(payload);
    if (!contact) return c.json({ ok: true, stored: false });

    try {
      await insertNatalContact(database, contact);
      return c.json({ ok: true, stored: true });
    } catch (error) {
      // Only the error's name: its message can carry what the visitor typed.
      console.error("natal contact insert failed", error instanceof Error ? error.name : "");
      return c.json({ ok: false }, 500);
    }
  });
  api.all("/natal-contact", (c) => c.body(null, 405));

  const panelPaths = ["/auth/*", "/staff-invite", "/admin/*"];
  if (staff) {
    for (const path of panelPaths) api.use(path, onlyAt(staff.siteUrl));
    for (const path of ["/auth/*", "/staff-invite"]) api.use(path, bodyLimit({ maxSize: 10_000 }));
    api.route("/", loginRoutes(staff, database));
    api.route("/admin", adminRoutes(database, staff, store));
  } else {
    for (const path of panelPaths) api.all(path, (c) => c.json(failure("panel_not_configured"), 503));
  }

  api.route("/", accountRoutes(accounts));
  api.route("/", storeRoutes(store, accounts));

  for (const [method, path] of placeholders) {
    api.on(method, path, (c) => c.json(failure("not_implemented"), 501));
  }

  api.notFound((c) => c.json(failure("not_found"), 404));
  api.onError((error, c) => {
    console.error("request failed", error.name);
    return c.json(failure("internal_error"), 500);
  });

  return api;
}
