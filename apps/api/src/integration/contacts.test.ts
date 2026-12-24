import { readFileSync } from "node:fs";
import type { IntegrationStatus, TeamContacts } from "@romantize/core";
import { afterEach, describe, expect, it } from "vitest";
import { createTestAccounts, password } from "../account/account.testing.ts";
import { requestOf } from "../store/crm-messages.ts";
import { createTestStore } from "../store/store.testing.ts";
import { tendOrders } from "../store/tending.ts";
import { feedKey, simulatedCrm } from "./crm.testing.ts";
import { readFeed } from "./feed.ts";
import { describeStore } from "./info.ts";
import { describeOrder } from "./orders.ts";
import { listForSale } from "./products.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;

const ana = (changes: Record<string, unknown> = {}) => ({
  id: "ct_1",
  version: 6,
  name: "Ana Souza",
  whatsapp: "5548936182576",
  email: "Ana@Example.com",
  ...changes,
});
const stored = async ({ database }: Shop) =>
  (await database.query("SELECT external_id AS id, version::integer, name, whatsapp, email FROM contacts ORDER BY external_id")).rows;
const contactsOf = async ({ panel }: Shop, query = "") => (await (await panel.request(`/contacts?${query}`)).json()) as TeamContacts;

describe("the copy of the contacts", () => {
  it("follows superbaileys by version, and keeps empty what is not a phone or an email", async () => {
    const shop = await createTestStore();
    const send = async (type: string, data: Record<string, unknown>) => {
      const response = await shop.event(type, data);
      return [response.status, await response.json()];
    };
    expect(await send("contact.changed", ana())).toEqual([200, { applied: true }]);
    expect(await send("contact.changed", ana({ version: 5, name: "Velha" }))).toEqual([200, { applied: false }]);
    expect(await stored(shop)).toEqual([{ ...ana(), email: "ana@example.com" }]);
    expect(await send("contact.changed", ana({ version: 7, whatsapp: "123@lid", email: "sem arroba", name: null }))).toEqual([200, { applied: true }]);
    expect(await stored(shop)).toEqual([{ id: "ct_1", version: 7, name: "", whatsapp: "", email: "" }]);
    expect(await send("contact.changed", ana({ id: 5 }))).toEqual([400, { error: "invalid", field: "data.id" }]);
  });

  it("keeps only the id of one that was erased there, until a newer version", async () => {
    const shop = await createTestStore();
    await shop.event("contact.changed", ana());
    await shop.event("contact.deleted", { id: "ct_1", version: 8 });
    expect(await stored(shop)).toEqual([{ id: "ct_1", version: 8, name: "", whatsapp: "", email: "" }]);
    expect((await contactsOf(shop)).contacts).toEqual([]);
    await shop.event("contact.changed", ana({ version: 7 }));
    expect((await contactsOf(shop)).contacts).toEqual([]);
    await shop.event("contact.changed", ana({ version: 9 }));
    expect((await contactsOf(shop)).contacts).toMatchObject([{ id: "ct_1", name: "Ana Souza" }]);
  });

  it("is searched by name without accents, by phone and by email, 30 at a time", async () => {
    const shop = await createTestStore();
    await shop.event("contact.changed", ana({ name: "Zoé Ávila" }));
    await shop.database.query(
      "INSERT INTO contacts (external_id, version, name, test) SELECT 'n' || n, 1, 'Pessoa ' || (n % 3), true FROM generate_series(1, 40) AS n",
    );
    for (const q of ["zoe avila", "3618-2576", "ana@ex"]) {
      expect((await contactsOf(shop, new URLSearchParams({ q }).toString())).contacts.map(({ id }) => id)).toEqual(["ct_1"]);
    }
    const first = await contactsOf(shop);
    const second = await contactsOf(shop, `after=${first.contacts.at(-1)?.id}`);
    expect([first.more, second.more]).toEqual([true, false]);
    expect(new Set([...first.contacts, ...second.contacts].map(({ id }) => id)).size).toBe(41);
  });
});

const conversations = async ({ database }: Shop) =>
  (await database.query<{ url: string }>("SELECT conversation_url AS url FROM contacts ORDER BY external_id")).rows.map(({ url }) => url);

describe("where the conversation with a contact is", () => {
  const conversationUrl = "https://painel.example.com/conversas/9";

  it("is kept with the contact while superbaileys says it", async () => {
    const shop = await createTestStore();
    await shop.event("contact.changed", ana({ conversationUrl }));
    expect(await conversations(shop)).toEqual([conversationUrl]);
    await shop.event("contact.changed", ana({ version: 7, conversationUrl: null }));
    expect(await conversations(shop)).toEqual([""]);
    await shop.event("contact.changed", ana({ version: 8, conversationUrl }));
    await shop.event("contact.changed", ana({ version: 9 }));
    expect(await conversations(shop)).toEqual([""]);
    await shop.event("contact.changed", ana({ version: 10, conversationUrl }));
    await shop.event("contact.deleted", { id: "ct_1", version: 11 });
    expect(await conversations(shop)).toEqual([""]);
    // A sale says it too, and only the contact's own message counts.
    expect((await shop.event("sale.won", shop.won({ contact: ana({ conversationUrl }) }))).status).toBe(200);
    expect(await conversations(shop)).toEqual([""]);
  });

  it.each([["javascript:alert(1)"], ["http://painel.example.com/9"], ["/conversas/9"], [9], [`${conversationUrl}${"9".repeat(1000)}`]])(
    "is empty when it is no https address: %s",
    async (wrong) => {
      const shop = await createTestStore();
      const response = await shop.event("contact.changed", ana({ conversationUrl: wrong }));
      expect([response.status, await response.json()]).toEqual([200, { applied: true }]);
      expect(await conversations(shop)).toEqual([""]);
      expect(await stored(shop)).toMatchObject([{ name: "Ana Souza" }]);
    },
  );
});

describe("how a message that the store asked for ended", () => {
  const requestId = "e2a9f1c4-3b7d-4c55-8f10-6f1f7a0d2b33";

  it.each([
    { requestId, status: "sent" },
    { requestId, status: "failed", error: "expired" },
    { requestId, status: "failed", error: "something new" },
  ])("is taken and changes nothing, because the store asked for none: %o", async (data) => {
    const shop = await createTestStore();
    const response = await shop.event("message.changed", data);
    expect([response.status, await response.json()]).toEqual([200, { applied: false }]);
    const { rows } = await shop.database.query("SELECT direction, type, subject, version, result, problem FROM integration_messages");
    expect(rows).toEqual([{ direction: "in", type: "message.changed", subject: requestId, version: null, result: "ignored", problem: "" }]);
    expect([await shop.count("contacts"), await shop.count("won_sales"), await shop.count("outbox_emails")]).toEqual([0, 0, 0]);
  });

  it.each([
    [{ status: "sent" }, "data.requestId"],
    [{ requestId: "1", status: "sent" }, "data.requestId"],
    [{ requestId: { toString: 1 }, status: "sent" }, "data.requestId"],
    [{ requestId, status: "queued" }, "data.status"],
    [{ requestId }, "data.status"],
  ])("is refused when it cannot be understood: %o", async (data, field) => {
    const shop = await createTestStore();
    const response = await shop.event("message.changed", data);
    expect([response.status, await response.json()]).toEqual([400, { error: "invalid", field }]);
  });
});

describe("whoever erases the account", () => {
  const confirm = (shop: Shop) => shop.database.query(`UPDATE customers SET "emailVerified" = true`);

  it("leaves the contacts too, and the sales that nobody paid, and no message brings them back", async () => {
    const shop = await createTestAccounts();
    const browser = await shop.join("ana@example.com");
    await confirm(shop);
    const conversationUrl = "https://painel.example.com/conversas/9";
    await shop.event("contact.changed", ana({ conversationUrl }));
    await shop.event("contact.changed", ana({ id: "ct_2", email: null, conversationUrl }));
    await shop.event("contact.changed", ana({ id: "ct_3", email: "bia@example.com", name: "Bia" }));
    const contact = (id: string, email: string | null) => ({ id, name: "Ana Souza", whatsapp: "5548936182576", email });
    await shop.event("sale.won", shop.won({ contact: contact("ct_2", "ana@example.com") }));
    await shop.event("sale.won", shop.won({ id: "deal_89", contact: contact("ct_1", null) }));
    await shop.event("sale.won", shop.won({ id: "deal_90", contact: contact("ct_1", "ana@example.com"), received: true, receivedCents: 6500 }));
    await shop.event("sale.won", shop.won({ id: "deal_91", contact: contact("ct_3", "bia@example.com") }));

    expect((await browser.post("/account/delete", { current: password })).status).toBe(200);
    expect((await stored(shop)).map(({ id, name }) => [id, name])).toEqual([["ct_1", ""], ["ct_2", ""], ["ct_3", "Bia"]]);
    const sales = async () =>
      (await shop.database.query("SELECT external_id AS id, name, lost_at IS NOT NULL AS lost FROM won_sales ORDER BY external_id")).rows;
    const after = [
      { id: "deal_88", name: "", lost: true },
      { id: "deal_89", name: "", lost: true },
      // Its money came, so the team still has something to deliver or to give back.
      { id: "deal_90", name: "Ana Souza", lost: false },
      { id: "deal_91", name: "Ana Souza", lost: false },
    ];
    expect(await sales()).toEqual(after);
    const again = await shop.event("contact.changed", ana({ version: 20, conversationUrl }));
    expect([again.status, await again.json()]).toEqual([200, { applied: false }]);
    expect(await conversations(shop)).toEqual(["", "", ""]);
    expect(await shop.taken(shop.event("sale.won", shop.won({ version: 20 })))).toMatchObject({ applied: false, sale: { state: "canceled" } });
    expect(await sales()).toEqual(after);
  });

  it("leaves alone the sales of whoever erased before", async () => {
    const shop = await createTestAccounts();
    const first = await shop.join("ana@example.com");
    await confirm(shop);
    await shop.event("contact.changed", ana());
    await first.post("/account/delete", { current: password });
    await shop.event("sale.won", shop.won({ contact: ana() }));
    const second = await shop.join("bia@example.com");
    await confirm(shop);
    expect((await second.post("/account/delete", { current: password })).status).toBe(200);
    expect(await shop.teamSales()).toMatchObject([{ externalId: "deal_88", state: "waiting" }]);
  });

  it("leaves a sale that is being paid too, which ends if that payment does not come", async () => {
    const shop = await createTestAccounts();
    const browser = await shop.join("ana@example.com");
    await confirm(shop);
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ contact: ana() })));
    const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
    expect((await shop.saleCall(sale.link, "/order", form)).status).toBe(201);
    await browser.post("/account/delete", { current: password });
    const { rows } = await shop.database.query("SELECT name, whatsapp, email FROM won_sales");
    expect(rows).toEqual([{ name: "", whatsapp: "", email: "" }]);
    const again = (version: number) => shop.taken(shop.event("sale.won", shop.won({ version, contact: ana() })));
    expect(await again(4)).toMatchObject({ applied: false, sale: { state: "paying" } });
    await shop.expire();
    await tendOrders(shop.store);
    expect(await again(5)).toMatchObject({ applied: false, sale: { state: "canceled", problem: null } });
    expect((await shop.database.query("SELECT name, whatsapp, email FROM won_sales")).rows).toEqual(rows);
  });

  it("changes nothing of an email that was never confirmed", async () => {
    const shop = await createTestAccounts();
    const browser = await shop.join("ana@example.com");
    await shop.event("contact.changed", ana());
    expect((await browser.post("/account/delete", { current: password })).status).toBe(200);
    expect(await stored(shop)).toMatchObject([{ name: "Ana Souza" }]);
  });
});

describe("reading again what superbaileys changed", () => {
  let close = async () => {};
  afterEach(() => close());

  async function connected() {
    const shop = await createTestStore();
    const crm = await simulatedCrm();
    close = crm.close;
    const read = async () => {
      await shop.database.query("UPDATE integration_state SET feed_asked_at = NULL");
      await readFeed(shop.store, { feed: { url: crm.feedUrl, key: feedKey } }, Date.now() + 60_000);
    };
    const state = async () =>
      (await shop.database.query("SELECT feed_next AS next, feed_problem AS problem FROM integration_state")).rows[0];
    return { shop, crm, read, state };
  }
  const change = (type: string, data: unknown) => ({ type, timestamp: new Date().toISOString(), data });

  it("finds what never arrived, page by page, and goes on from there", async () => {
    const { shop, crm, read, state } = await connected();
    await shop.event("contact.changed", ana());
    crm.pages = {
      "": { changes: [change("contact.changed", ana()), change("sale.won", shop.won())], next: "a 1" },
      "a 1": { changes: [change("contact.changed", ana({ id: "ct_2", name: "Bia" }))], next: "b" },
      b: { changes: [], next: "b" },
    };
    await read();
    expect(crm.asked).toEqual([null, "a 1", "b"].map((after) => ({ after, authorization: `Bearer ${feedKey}` })));
    expect(await state()).toEqual({ next: "b", problem: "" });
    expect(await stored(shop)).toHaveLength(2);
    expect(await shop.teamSales()).toMatchObject([{ externalId: "deal_88", state: "waiting" }]);
    const { rows } = await shop.database.query("SELECT subject, result FROM integration_messages WHERE direction = 'read' ORDER BY id");
    expect(rows).toEqual([
      { subject: "ct_1", result: "ignored" },
      { subject: "deal_88", result: "applied" },
      { subject: "ct_2", result: "applied" },
    ]);
    await read();
    expect(crm.asked.at(-1)?.after).toBe("b");
    expect(await stored(shop)).toHaveLength(2);
  });

  it("asks every 10 minutes, and only with an address", async () => {
    const { shop, crm, read } = await connected();
    crm.pages = { "": { changes: [], next: "a" }, a: { changes: [], next: "a" } };
    await read();
    const again = () => readFeed(shop.store, { feed: { url: crm.feedUrl, key: feedKey } }, Date.now() + 60_000);
    await again();
    await shop.database.query("UPDATE integration_state SET feed_asked_at = now() - interval '9 minutes'");
    await again();
    expect(crm.asked).toHaveLength(1);
    await shop.database.query("UPDATE integration_state SET feed_asked_at = now() - interval '11 minutes'");
    await readFeed(shop.store, { feed: null }, Date.now() + 60_000);
    expect(crm.asked).toHaveLength(1);
    await again();
    expect(crm.asked).toHaveLength(2);
  });

  it("takes the others when one cannot be understood, and lists why", async () => {
    const { shop, crm, read, state } = await connected();
    crm.pages = {
      "": { changes: [change("deal.moved", { id: "x" }), null, change("sale.won", shop.won({ items: [] })), change("contact.changed", ana())], next: "a" },
      a: { changes: [], next: "a" },
    };
    await read();
    expect(await stored(shop)).toHaveLength(1);
    expect((await state())?.next).toBe("a");
    const { rows } = await shop.database.query("SELECT result, problem FROM integration_messages ORDER BY id");
    expect(rows).toEqual([
      { result: "refused", problem: "type" },
      { result: "refused", problem: "type" },
      { result: "refused", problem: "data.items" },
      { result: "applied", problem: "" },
    ]);
  });

  it("goes on past a character that the database cannot keep", async () => {
    const { shop, crm, read, state } = await connected();
    crm.pages = {
      "": { changes: [change("contact.changed", ana({ name: "Ana\0" })), change("x\0", { id: "y\0" }), change("contact.changed", ana({ id: "ct_2\0" })), change("contact.changed", ana({ id: "ct_3" }))], next: "a" },
      a: { changes: [], next: "a" },
    };
    await read();
    expect(await state()).toEqual({ next: "a", problem: "" });
    expect(await stored(shop)).toMatchObject([{ id: "ct_1", name: "Ana" }, { id: "ct_3" }]);
    expect((await shop.event("contact.changed", ana({ id: "ct_2\0" }))).status).toBe(400);
  });

  it("keeps its point when the answer fails, or does not move", async () => {
    const { crm, read, state } = await connected();
    crm.pages = { "": { changes: [change("contact.changed", ana())], next: "a" } };
    await read();
    expect(await state()).toEqual({ next: "a", problem: "resposta 500" });
    for (const page of ["<html>", { changes: [] }, { next: "b" }, { changes: [], next: 5 }]) {
      crm.pages = { a: page };
      await read();
      expect(await state()).toEqual({ next: "a", problem: "resposta em outro formato" });
    }
    crm.pages = { a: { changes: [change("contact.changed", ana())], next: "a" } };
    crm.asked.length = 0;
    await read();
    expect(crm.asked).toHaveLength(1);
    expect((await state())?.problem).toBe("o ponto da releitura não avançou");
  });

  it("leaves for the next round what is past 20 pages", async () => {
    const { shop, crm, read, state } = await connected();
    crm.pages = Object.fromEntries(
      Array.from({ length: 30 }, (_, page) => [page ? String(page) : "", { changes: [change("contact.changed", ana({ id: `c${page}` }))], next: String(page + 1) }]),
    );
    await read();
    expect(crm.asked).toHaveLength(20);
    expect(await state()).toMatchObject({ next: "20", problem: "" });
    const { rows } = await shop.database.query("SELECT feed_asked_at FROM integration_state");
    expect(rows).toEqual([{ feed_asked_at: null }]);
  });
});

describe("what the team sees", () => {
  const status = async ({ panel }: Shop) => (await (await panel.request("/integration")).json()) as IntegrationStatus;

  it("says what is on, what waits and what happened, without what was said", async () => {
    const shop = await createTestStore();
    expect(await status(shop)).toMatchObject({ test: true, receives: true, isRead: true, sends: "simulated", feeds: false, lastIn: null, waiting: 0, messages: [] });
    await shop.event("contact.changed", ana());
    await shop.order();
    const now = await status(shop);
    expect(now).toMatchObject({ waiting: 1, contacts: 1, stopped: [], messages: [{ direction: "in", type: "contact.changed", subject: "ct_1", result: "applied" }] });
    expect(JSON.stringify(now)).not.toMatch(/Ana|5548|example\.com/);
  });

  it("starts again what stopped", async () => {
    const shop = await createTestStore();
    const { number } = await shop.order();
    await shop.database.query(
      "INSERT INTO order_sends (order_id, version, stopped_at, problem) SELECT order_id, version, now(), 'resposta 500' FROM order_changes",
    );
    expect(await status(shop)).toMatchObject({ waiting: 0, stoppedCount: 1, stopped: [{ number, problem: "resposta 500" }] });
    const after = (await (await shop.panel.request("/integration/retry", { method: "POST" })).json()) as IntegrationStatus;
    expect(after).toMatchObject({ waiting: 1, stoppedCount: 0 });
  });

  it("simulates a sale only in test", async () => {
    const shop = await createTestStore();
    const simulate = () => shop.panel.request("/integration/simulate", { method: "POST" });
    expect((await simulate()).status).toBe(200);
    const [sale] = await shop.teamSales();
    expect(sale).toMatchObject({ state: "waiting", problem: null, name: "Cliente de exemplo" });
    expect((await shop.saleCall(sale?.link ?? "")).status).toBe(200);
    shop.store.test = false;
    expect((await simulate()).status).toBe(404);
  });
});

describe("docs/integration.md", () => {
  const text = readFileSync(new URL("../../../../docs/integration.md", import.meta.url), "utf8");
  const examples = (mark: string) =>
    [...text.matchAll(new RegExp(`<!-- ${mark} -->\\n\`\`\`json\\n([\\s\\S]*?)\`\`\``, "g"))].map(([, json = ""]) => JSON.parse(json));

  /** The store of the examples: two of its candle cost R$ 130. */
  async function documented() {
    const shop = await createTestStore({ stock: 5 });
    const id = "0b0f6c1e-2f5e-4a57-9d1c-3f1f0a9f2b10";
    await shop.database.query("UPDATE product_sizes SET id = $2 WHERE id = $1", [shop.sizeId, id]);
    const restore = () => shop.database.query("UPDATE product_sizes SET id = $1 WHERE id = $2", [shop.sizeId, id]);
    return { shop, restore };
  }

  it("has examples that the store takes as they are", async () => {
    const { shop, restore } = await documented();
    const messages = examples("example");
    expect(messages.map(({ type }) => type)).toEqual(["contact.changed", "contact.deleted", "sale.won", "sale.lost", "message.changed"]);
    try {
      for (const { type, data } of messages) {
        const response = await shop.event(type, data);
        const answer = (await response.json()) as { applied: boolean; sale?: { itemsCents: number; discountCents: number } };
        expect([type, response.status, answer.applied]).toEqual([type, 200, type !== "message.changed"]);
        if (type === "sale.won") expect(answer.sale).toMatchObject({ itemsCents: 13000, discountCents: 1000, state: "waiting" });
      }
    } finally {
      await shop.database.query("TRUNCATE won_sales CASCADE");
      await restore();
    }
  });

  it("describes every field of a message that is asked for, and no other", async () => {
    const shop = await createTestStore();
    await shop.taken(shop.event("sale.won", shop.won()));
    const [card] = (await shop.board()).cards;
    if (!card) throw new Error("no sale");
    const asked = requestOf(card, { id: "1", kind: "link", channel: "crm", text: "Olá" }, { id: "1", name: "Bia" });
    const [{ data }] = examples("asked");
    expect([Object.keys(data), Object.keys(data.contact)]).toEqual([Object.keys(asked), Object.keys(asked.contact)]);
    expect(data.purpose).toBe(asked.purpose);
  });

  it("describes every field of an order, and no other", async () => {
    const shop = await createTestStore();
    await shop.paidOrder();
    const { rows } = await shop.database.query<{ id: string }>("SELECT id FROM orders");
    const order = await describeOrder(shop.store, shop.database, rows[0]?.id ?? "", 1);
    const [{ data }] = examples("order");
    expect(Object.keys(data)).toEqual(Object.keys(order));
    expect(Object.keys(data.customer)).toEqual(Object.keys(order.customer));
    expect(Object.keys(data.items[0])).toEqual(Object.keys(order.items[0] ?? {}));
  });

  it("describes every field of a candle, and no other", async () => {
    const { store } = await createTestStore();
    const { products } = await listForSale(store);
    expect(Object.keys(examples("product")[0])).toEqual(Object.keys(products[0] ?? {}));
  });

  it("says of the store what the store says", async () => {
    const { store } = await createTestStore();
    expect(examples("info")).toEqual([describeStore(store)]);
  });

  it("has a page of changes that the store reads", async () => {
    const shop = await createTestStore();
    const crm = await simulatedCrm();
    const [page] = examples("feed");
    crm.pages = { "": page, [page.next]: { changes: [], next: page.next } };
    await readFeed(shop.store, { feed: { url: crm.feedUrl, key: feedKey } }, Date.now() + 60_000).finally(crm.close);
    expect(await stored(shop)).toMatchObject([{ id: "ct_1", version: 6, email: "ana@exemplo.com" }]);
  });
});
