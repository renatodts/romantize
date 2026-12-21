import { Hono } from "hono";
import { type Database, insertNatalContact } from "./database.ts";
import { parseNatalContact } from "./natal-contact.ts";

/** Store routes that exist only as an address. They read and write nothing. */
const placeholders: [method: string, path: string][] = [
  ["GET", "/cep/:cep"],
  ["POST", "/shipping/quotes"],
  ["POST", "/orders"],
  ["GET", "/orders/:id"],
  ["POST", "/orders/:id/payment"],
  ["ALL", "/auth/*"],
  ["ALL", "/account/*"],
  ["ALL", "/admin/*"],
  ["POST", "/webhooks/mercado-pago"],
  ["POST", "/webhooks/melhor-envio"],
];

const failure = (code: string) => ({ error: { code } });

export function createApi(database: Database, version = "dev") {
  const api = new Hono().basePath("/api");

  api.get("/health", (c) => c.json({ status: "ok", version }));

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
