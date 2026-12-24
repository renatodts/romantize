import { expect, it } from "vitest";
import { createTestStore, crmReadKey } from "../store/store.testing.ts";

const shop = await createTestStore();
const read = (key = crmReadKey) => shop.api.request("/api/integration/team", { headers: { authorization: `Bearer ${key}` } });

it("lists the team, also who left, and nobody else", async () => {
  await shop.database.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "role") VALUES ('team-2', 'Caio', 'caio@romantize.test', true, NULL)`,
  );
  await shop.database.query("INSERT INTO staff_invites (email, token_hash, expires_at) VALUES ('duda@romantize.test', 'x', now() + interval '1 hour')");
  await shop.database.query(`INSERT INTO customers ("id", "name", "email", "emailVerified") VALUES ('c1', 'Olga', 'olga@exemplo.com', true)`);
  const response = await read();
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { people } = (await response.json()) as { people: { id: string }[] };
  // The whole answer, so that no other field ever goes. The first id is the `requestedById` of the sales' tests.
  expect(people.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
    { id: "team-1", name: "Bia", email: "bia@romantize.test", active: true },
    { id: "team-2", name: "Caio", email: "caio@romantize.test", active: false },
  ]);
});

it("is shut without the key to read", async () => {
  expect((await read("another")).status).toBe(401);
  expect((await shop.api.request("/api/integration/team")).status).toBe(401);
  const { createApi } = await import("../app.ts");
  expect((await createApi(shop.database, { store: shop.store }).request("/api/integration/team")).status).toBe(503);
});
