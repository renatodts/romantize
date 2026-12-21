import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { createApi } from "./app.ts";

const database = new PGlite();
const api = createApi(database);

beforeAll(async () => {
  const migrations = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    await database.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
});

afterEach(() => database.exec("DELETE FROM natal_contacts"));

const send = (body: string, target = api) =>
  target.request("/api/natal-contact", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

async function rows() {
  const result = await database.query("SELECT name, email, whatsapp, candle FROM natal_contacts");
  return result.rows;
}

describe("POST /api/natal-contact", () => {
  test("cleans and stores a contact", async () => {
    const response = await send(
      JSON.stringify({
        name: "  Ana  ",
        email: " Ana@Example.COM ",
        whatsapp: "+55 (48) 93618-2576",
        candle: "belem",
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, stored: true });
    expect(await rows()).toEqual([
      { name: "Ana", email: "ana@example.com", whatsapp: "+5548936182576", candle: "belem" },
    ]);
  });

  test("limits each field and ignores what is not text", async () => {
    await send(
      JSON.stringify({ name: "a".repeat(81), email: 7, whatsapp: "1".repeat(20), candle: "belem" }),
    );
    expect(await rows()).toEqual([
      { name: "a".repeat(80), email: null, whatsapp: "1".repeat(15), candle: "belem" },
    ]);
  });

  test("stores a contact from an unknown candle without the candle", async () => {
    await send(JSON.stringify({ name: "Ana", candle: "calma" }));
    expect(await rows()).toEqual([{ name: "Ana", email: null, whatsapp: null, candle: null }]);
  });

  test.each([
    JSON.stringify({ name: "  ", email: "", whatsapp: " - ", candle: "belem" }),
    "null",
    "[]",
  ])("stores nothing for %s", async (body) => {
    const response = await send(body);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, stored: false });
    expect(await rows()).toEqual([]);
  });

  test("refuses invalid JSON", async () => {
    const response = await send("{");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false });
  });

  test("refuses other methods", async () => {
    expect((await api.request("/api/natal-contact")).status).toBe(405);
  });

  test("answers 500 when the database is down, without logging the contact", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = createApi({ query: () => Promise.reject(new Error("failed for ana@example.com")) });
    const response = await send(JSON.stringify({ email: "ana@example.com" }), broken);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
    log.mockRestore();
  });
});

test("health answers without the database", async () => {
  const offline = createApi({ query: () => Promise.reject(new Error("down")) });
  const response = await offline.request("/api/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test.each([
  ["GET", "/api/cep/88010000"],
  ["POST", "/api/shipping/quotes"],
  ["POST", "/api/orders"],
  ["GET", "/api/orders/1"],
  ["POST", "/api/orders/1/payment"],
  ["POST", "/api/auth/sign-in"],
  ["GET", "/api/account/orders"],
  ["PUT", "/api/admin/products/1"],
  ["POST", "/api/webhooks/mercado-pago"],
  ["POST", "/api/webhooks/melhor-envio"],
])("%s %s is only a placeholder", async (method, path) => {
  const response = await api.request(path, { method });
  expect(response.status).toBe(501);
  expect(await response.json()).toEqual({ error: { code: "not_implemented" } });
});

test("an unknown route answers 404", async () => {
  const response = await api.request("/api/nothing");
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: { code: "not_found" } });
});
