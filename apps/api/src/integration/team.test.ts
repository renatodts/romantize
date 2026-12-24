import { afterEach, describe, expect, it } from "vitest";
import { changeStaffEmail, inviteStaff, removeStaff } from "../staff/invites.ts";
import { createTestStore, crmReadKey } from "../store/store.testing.ts";
import { sendSecret, simulatedCrm } from "./crm.testing.ts";
import { secretKey } from "./signature.ts";
import { retryTeam, tellTeam } from "./team.ts";
import { work } from "./work.ts";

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

describe("telling superbaileys that the team changed", () => {
  let close = async () => {};
  afterEach(() => close());

  async function connected() {
    const fresh = await createTestStore();
    const crm = await simulatedCrm();
    close = crm.close;
    const { database } = fresh;
    await database.query(`DELETE FROM "user" WHERE "id" <> 'team-1'`);
    await database.query(`UPDATE "user" SET "name" = 'Bia', "email" = 'bia@romantize.test', "role" = 'staff'`);
    const send = { url: crm.url, key: secretKey(sendSecret) as Buffer };
    const round = () => tellTeam(fresh.store, { send });
    const later = (since = "1 minute") =>
      database.query(`UPDATE integration_state SET team_next_at = now(), team_failing_since = team_failing_since - interval '${since}'`);
    return { ...fresh, crm, send, round, later };
  }

  it("tells the first list, then each change once, and never who", async () => {
    const { crm, round, database } = await connected();
    const changes = [
      () => changeStaffEmail(database, "bia@romantize.test", "bia.nova@romantize.test"),
      () => database.query(`UPDATE "user" SET "name" = 'Beatriz'`),
      () => removeStaff(database, "bia.nova@romantize.test"),
      () => database.query(`INSERT INTO "user" ("id", "name", "email", "emailVerified", "role") VALUES ('team-3', 'Duda', 'duda@romantize.test', true, 'staff')`),
    ];
    await round();
    await round();
    expect(crm.received).toHaveLength(1);
    for (const change of changes) {
      await change();
      await round();
      await round();
    }
    expect(crm.received.map(({ id, type, data }) => [id, type, data])).toEqual([1, 2, 3, 4, 5].map((n) => [`team_${n}`, "team.changed", {}]));
    // An invitation alone changes nothing there, and neither does a session.
    await inviteStaff(database, "https://loja.test", "nova@romantize.test");
    await database.query(`UPDATE "user" SET "updatedAt" = now(), "twoFactorEnabled" = true`);
    await round();
    expect(crm.received).toHaveLength(5);
    await database.query("DELETE FROM staff_invites WHERE email = 'nova@romantize.test'");
  });

  it("tries again with the same id, 1, 2, 4... minutes later, and once for changes that came together", async () => {
    const { crm, round, later, database } = await connected();
    crm.answer = 503;
    expect(await round()).toBe(false);
    expect(await round()).toBe(true);
    await later();
    await round();
    expect(crm.received.map(({ id }) => id)).toEqual(["team_1", "team_1"]);
    const { rows } = await database.query("SELECT round(extract(epoch FROM team_next_at - now()) / 60)::integer AS minutes FROM integration_state");
    expect(rows).toEqual([{ minutes: 2 }]);

    crm.answer = { status: 200, body: { applied: false } };
    await database.query(`UPDATE "user" SET "name" = 'Bea'`);
    await database.query(`UPDATE "user" SET "name" = 'Beatriz'`);
    await round();
    await later();
    await round();
    expect(crm.received.map(({ id }) => id)).toEqual(["team_1", "team_1", "team_2"]);
    const { rows: notes } = await database.query("SELECT type, result, problem FROM integration_messages ORDER BY id");
    expect(notes).toEqual([
      { type: "team.changed", result: "failed", problem: "resposta 503" },
      { type: "team.changed", result: "failed", problem: "resposta 503" },
      { type: "team.changed", result: "sent", problem: "" },
    ]);
  });

  it("does not lose a change that comes while it tells another", async () => {
    const { crm, round, database } = await connected();
    crm.answer = async ({ id }) => {
      if (id === "team_1") {
        await database.query(`UPDATE "user" SET "name" = 'Beatriz'`);
        await database.query("UPDATE integration_state SET team_seen = 'another', team_version = 2");
      }
      return 200;
    };
    await round();
    await round();
    expect(crm.received.map(({ id }) => id)).toEqual(["team_1", "team_3"]);
  });

  it("stops after 3 days, and starts again by hand or with a new change", async () => {
    const { crm, round, later, store, database } = await connected();
    crm.answer = 400;
    await round();
    // The first try after the 3 days is the last one, as of an order.
    await later("73 hours");
    await round();
    await later();
    await round();
    expect(crm.received).toHaveLength(2);
    await retryTeam(store);
    await round();
    await later("73 hours");
    await round();
    await later();
    await round();
    expect(crm.received).toHaveLength(4);
    await database.query(`UPDATE "user" SET "name" = 'Beatriz'`);
    crm.answer = 200;
    await round();
    expect(crm.received.map(({ id }) => id)).toEqual([...Array(4).fill("team_1"), "team_2"]);
  });

  it("arrives with the first try after the 3 days", async () => {
    const { crm, round, later, database } = await connected();
    crm.answer = 400;
    await round();
    crm.answer = 200;
    await later("73 hours");
    await round();
    expect(crm.received).toHaveLength(2);
    expect((await database.query("SELECT team_accepted, team_stopped FROM integration_state")).rows).toEqual([{ team_accepted: 1, team_stopped: false }]);
  });

  it("waits for the address, and for the orders when superbaileys is silent", async () => {
    const { crm, send, store, integration, order, database } = await connected();
    expect(await tellTeam(store, { send: null })).toBe(true);
    await order();
    crm.answer = 503;
    expect(await work(store, { ...integration, send })).toBe(false);
    expect(crm.received.map(({ type }) => type)).toEqual(["order.changed"]);
    crm.answer = 200;
    await database.query("UPDATE order_sends SET next_at = now()");
    expect(await work(store, { ...integration, send })).toBe(true);
    expect(crm.received.map(({ type }) => type)).toEqual(["order.changed", "order.changed", "team.changed"]);
  });
});
