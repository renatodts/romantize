import { afterEach, describe, expect, test, vi } from "vitest";
import { createApi } from "./app.ts";
import type { Database } from "./database.ts";
import { createTestDatabase } from "./pglite.testing.ts";

const { database } = await createTestDatabase();
const api = createApi(database);

const down = (message: string): Database => ({
  query: () => Promise.reject(new Error(message)),
  transaction: () => Promise.reject(new Error(message)),
});

afterEach(async () => {
  await database.query("DELETE FROM natal_contacts");
});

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
  test("refuses what is too big and what comes too often, and stores nothing of it", async () => {
    const target = createApi(database);
    const from = (address: string, body: string) =>
      target.request("/api/natal-contact", { method: "POST", headers: { "x-forwarded-for": `9.9.9.9, ${address}` }, body });
    const big = await from("1.1.1.1", JSON.stringify({ name: "Ana", candle: "x".repeat(10_000) }));
    expect([big.status, await big.json()]).toEqual([413, { ok: false }]);
    for (let sent = 0; sent < 120; sent++) await from("2.2.2.2", "{}");
    const often = await from("2.2.2.2", JSON.stringify({ name: "Ana" }));
    expect([often.status, await often.json()]).toEqual([429, { ok: false }]);
    expect(await rows()).toEqual([]);
    expect((await from("3.3.3.3", JSON.stringify({ name: "Bia" }))).status).toBe(200);
  });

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
    const broken = createApi(down("failed for ana@example.com"));
    const response = await send(JSON.stringify({ email: "ana@example.com" }), broken);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
    log.mockRestore();
  });
});

test("health answers without the database", async () => {
  const offline = createApi(down("down"), { version: "abc123" });
  const response = await offline.request("/api/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", version: "abc123" });
});

test("the notices of the carriers are off with the store", async () => {
  const response = await api.request("/api/webhooks/melhor-envio", { method: "POST" });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: { code: "store_off" } });
});

test("an unknown route answers 404", async () => {
  const response = await api.request("/api/nothing");
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: { code: "not_found" } });
});
