import { randomUUID } from "node:crypto";
import type { BoardCard, TeamMessage, TeamOrder, TeamSaleDetail } from "@romantize/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { crmAt } from "../integration/ask.ts";
import { forgetPerson } from "../integration/contacts.ts";
import { type Answered, type Received, sendSecret, simulatedCrm } from "../integration/crm.testing.ts";
import { secretKey } from "../integration/signature.ts";
import { readStatus } from "../integration/team-routes.ts";
import { work } from "../integration/work.ts";
import { askAgain } from "./crm-messages.ts";
import { createTestStore, crmReadKey, refusal } from "./store.testing.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;
let shop: Shop;
let crm: Awaited<ReturnType<typeof simulatedCrm>>;
beforeEach(async () => {
  shop = await createTestStore({ stock: 50 });
  crm = await simulatedCrm();
  const send = { url: crm.url, key: secretKey(sendSecret) as Buffer };
  shop.store.crm = crmAt(shop.database, send, 300);
  // Only the messages are of interest, and not the orders that are told too.
  shop.integration.send = null;
  crm.answer = { body: { status: "sent" } };
});
afterEach(async () => {
  vi.restoreAllMocks();
  await crm.close();
});

const sql = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await shop.database.query<T & object>(text, params)).rows;
const form = (kind: string, changes: object = {}) => ({ id: randomUUID() as string, kind, channel: "crm", text: "Olá, Ana! Tudo bem?", ...changes });
const round = () => askAgain(shop.store, Date.now() + 60_000);
/** Moves every message to the past, with its next try. */
const wait = (interval: string) =>
  sql(`UPDATE purchase_messages SET created_at = created_at - interval '${interval}', next_at = next_at - interval '${interval}'`);
const kept = async () => (await sql<{ outcome: string; problem: string; said: string; asks: boolean; waits: boolean }>(
  "SELECT crm_outcome AS outcome, problem, said, request IS NOT NULL AS asks, next_at IS NOT NULL AS waits FROM purchase_messages ORDER BY created_at",
));
const ana = { id: "ct_1", name: "Ana Souza", whatsapp: "5548936182576", email: "ana@example.com" };

async function sale(changes: object = {}) {
  const { sale: found } = await shop.taken(shop.event("sale.won", shop.won({ contact: ana, ...changes })));
  const card = async () => (await shop.board()).cards.find((one) => one.kind === "sale");
  const id = (await card())?.id ?? "";
  const answered = (kind: string, more?: object) => shop.teamSale(`${id}/messages`, form(kind, more));
  const write = async (kind: string, more?: object) => (await (await answered(kind, more)).json()) as TeamSaleDetail;
  const read = async () => (await (await shop.panel.request(`/sales/${id}`)).json()) as TeamSaleDetail;
  return { id, link: found.link, card, answered, write, read };
}

/** Writes about an order, and gives its newest message. */
async function writes(number: number, kind: string, more?: object) {
  const { messages } = await shop.teamOrder(number, "messages", form(kind, more));
  return messages[0] as TeamMessage;
}
const refused = async (number: number, kind: string, more?: object) => refusal(await shop.team(number, "messages", form(kind, more)));

describe("a message that the CRM is asked for", () => {
  test("carries the text with the link, who asked and what it is about", async () => {
    const { link, write } = await sale();
    const before = Date.now();
    const id = randomUUID();
    const { messages, card } = await write("link", { id, text: " Olá!\nSua compra: " });
    expect(crm.received).toHaveLength(1);
    const [asked] = crm.received as [Received];
    expect(asked).toMatchObject({ id: `message_${id}`, type: "message.requested" });
    expect(asked.data).toEqual({
      requestId: id,
      contact: { id: null, name: "Ana Souza", whatsapp: "5548936182576" },
      text: `Olá!\nSua compra:\n${link}`,
      purpose: "sale_link",
      saleId: "deal_88",
      orderNumber: null,
      requestedBy: "Bia",
      requestedById: "team-1",
    });
    expect(Math.abs(Date.parse(asked.timestamp) - before)).toBeLessThan(5000);
    expect(messages).toMatchObject([{ id, kind: "link", channel: "crm", state: "sent", by: "Bia", at: asked.timestamp, freeAt: null }]);
    expect(card).toMatchObject({ whatsappBy: "crm", linkSentAt: asked.timestamp, crmTrouble: null });
  });

  test("says what each one is for, with the number of the order and the id of its sale", async () => {
    const open = await shop.order({ email: "outra@example.com" });
    await writes(open.number, "pay");
    const paid = await shop.paidOrder();
    await writes(paid.number, "talk");
    const { link, card } = await sale();
    const { items: _, ...data } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
    await shop.saleCall(link, "/order", data);
    expect(await card()).toBeUndefined();
    const [ofSale] = await shop.teamList("show=unpaid&q=Ana");
    await writes(ofSale?.number ?? 0, "pay");
    expect(crm.received.map(({ data: asked }) => [asked.purpose, asked.saleId, asked.orderNumber])).toEqual([
      ["payment_reminder", null, open.number],
      ["other", null, paid.number],
      ["payment_reminder", "deal_88", ofSale?.number],
    ]);
  });

  test("is asked once, however many times the page asks, also at once", async () => {
    const { number } = await shop.paidOrder();
    const same = { id: randomUUID() };
    await Promise.all([1, 2, 3].map(() => writes(number, "talk", same)));
    await writes(number, "talk", same);
    expect(crm.received).toHaveLength(1);
    expect(await shop.count("purchase_messages")).toBe(1);
  });

  test("lets the CRM read the store before it answers", async () => {
    const { number } = await shop.paidOrder();
    const read = (path: string) => shop.api.request(`/api/integration/${path}`, { headers: { authorization: `Bearer ${crmReadKey}` } });
    crm.answer = async () => {
      expect([(await read("info")).status, (await read("products")).status]).toEqual([200, 200]);
      return { body: { status: "sent" } };
    };
    expect(await writes(number, "talk")).toMatchObject({ state: "sent" });
  });

  test("is on its way while it is in the queue there, and ends by what the CRM tells later", async () => {
    const { number } = await shop.paidOrder();
    crm.answer = { body: { status: "queued" } };
    const { id, state, at, freeAt } = await writes(number, "talk");
    expect(state).toBe("waiting");
    expect(Date.parse(freeAt ?? "") - Date.parse(at)).toBe(16 * 60_000);
    expect(await shop.taken(shop.event("message.changed", { requestId: id, status: "sent" }))).toEqual({ applied: true });
    expect((await shop.teamOrder(number)).messages).toMatchObject([{ state: "sent", freeAt: null }]);
    expect(await kept()).toEqual([{ outcome: "sent", problem: "", said: "", asks: false, waits: false }]);
  });

  test.each<[string, Answered, string, string]>([
    ["a number out of the list of a test", { status: 422, body: { error: "test_number_only", message: "Este número não está na lista de teste." } }, "test_number_only", "Este número não está na lista de teste."],
    ["a request that came too late", { status: 422, body: { error: "expired", message: "O prazo acabou." } }, "expired", "O prazo acabou."],
    ["a refusal without words", { status: 422 }, "", ""],
    ["too many", { status: 429, body: { error: "rate_limited" } }, "busy", ""],
    ["no WhatsApp there", { status: 503, body: { error: "whatsapp_disconnected" } }, "whatsapp_disconnected", ""],
    ["out of service", { status: 503 }, "unavailable", ""],
    ["a wrong signature", { status: 401, body: { error: "bad_signature" } }, "status_401", ""],
    ["no such address", 404, "status_404", ""],
    ["not there yet", { body: {} }, "not_ready", ""],
    ["an answer of something else", { body: { applied: true } }, "not_ready", ""],
    ["nothing", 200, "not_ready", ""],
    ["one that did not leave", { body: { status: "failed", error: "send_error" } }, "send_error", ""],
    ["a reason that is not a code", { body: { status: "failed", error: "Olá <b>" } }, "", ""],
  ])("does not leave after %s, and is never asked for again", async (_, answer, problem, said) => {
    const { number } = await shop.paidOrder();
    crm.answer = answer;
    const { card, messages } = await shop.teamOrder(number, "messages", form("talk"));
    expect(messages).toMatchObject([{ state: "failed", problem, said, freeAt: null }]);
    expect(card.crmTrouble).toBe("failed");
    for (const time of ["1 minute", "20 minutes", "2 days"]) {
      await wait(time);
      await round();
    }
    expect(crm.received).toHaveLength(1);
    expect(await kept()).toEqual([{ outcome: "failed", problem, said, asks: false, waits: false }]);
    // Any other way is free at once.
    expect(await writes(number, "talk", { channel: "email" })).toMatchObject({ state: "waiting" });
    expect((await shop.teamOrder(number)).card.crmTrouble).toBeNull();
  });

  test("does not follow the CRM to another address", async () => {
    const { number } = await shop.paidOrder();
    crm.answer = 307;
    crm.headers = { location: `${crm.url}/other` };
    expect(await writes(number, "talk")).toMatchObject({ state: "failed", problem: "status_307" });
    expect(crm.received).toHaveLength(1);
  });

  test("does not leave with what no longer fits, or without a number", async () => {
    const { number } = await shop.paidOrder();
    expect(await refused(number, "pay")).toEqual([409, "not_now"]);
    const { answered } = await sale({ contact: { ...ana, whatsapp: null } });
    expect(await refusal(await answered("link"))).toEqual([409, "not_now"]);
    expect([crm.received, await shop.count("purchase_messages")]).toEqual([[], 0]);
  });

  test("of a test purchase does not leave by the store that is real", async () => {
    const { number } = await shop.paidOrder();
    await shop.event("contact.changed", { ...ana, version: 1, conversationUrl: `https://${shop.store.crm?.host}/conversas/1` });
    await sql("UPDATE contacts SET test = NOT test");
    shop.store.test = false;
    await sql("UPDATE orders SET test = true");
    expect((await shop.teamOrder(number)).card).toMatchObject({ whatsappBy: "app", conversationUrl: null });
    expect(await refused(number, "talk")).toEqual([409, "not_now"]);
    expect(crm.received).toEqual([]);
  });

  test("is listed with how it went, and without what it said", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { number } = await shop.paidOrder();
    const id = randomUUID();
    crm.answer = { status: 422, body: { error: "no_whatsapp", message: "Ana não tem WhatsApp." } };
    await writes(number, "talk", { id, text: "Segredo de Ana" });
    const status = await readStatus(shop.store, shop.integration);
    expect(status).toMatchObject({ writes: true, lastOut: null });
    expect(status.messages[0]).toMatchObject({ direction: "out", type: "message.requested", subject: id, result: "failed", problem: "resposta 422: no_whatsapp" });
    crm.answer = { body: { status: "sent" } };
    await writes(number, "talk");
    expect((await readStatus(shop.store, shop.integration)).messages[0]).toMatchObject({ result: "sent", problem: "" });
    // A 200 is not enough.
    for (const [body, problem] of [[{}, "resposta 200: sem o estado da mensagem"], [{ status: "failed", error: "send_error" }, "resposta 200: send_error"]] as const) {
      crm.answer = { body };
      await writes(number, "talk");
      expect((await readStatus(shop.store, shop.integration)).messages[0]).toMatchObject({ result: "failed", problem });
    }
    expect(JSON.stringify([await sql("SELECT * FROM integration_messages"), log.mock.calls])).not.toMatch(/Segredo|Ana/);
  });
});

describe("a message that nobody knows if it left", () => {
  const unsure = async (answer: Answered = 0) => {
    const { number } = await shop.paidOrder();
    crm.answer = answer;
    const message = await writes(number, "talk");
    return { number, message };
  };

  test.each<[string, Answered]>([
    ["silence", 0],
    ["an error", 500],
    ["an error on the way", { status: 502, body: "<html>" }],
    ["an answer that was cut", { body: { status: "sent" }, cut: true }],
    ["one that ends in the middle", { body: '{"status":"se' }],
  ])("is asked for again after %s, as it was, and sends no other", async (_, answer) => {
    const { number, message } = await unsure(answer);
    expect(message).toMatchObject({ state: "unsure" });
    expect((await shop.teamOrder(number)).card.crmTrouble).toBe("unsure");
    await round();
    expect(crm.received).toHaveLength(1);
    await wait("31 seconds");
    crm.answer = { body: { status: "sent" } };
    await round();
    const [first, second] = crm.received as [Received, Received];
    expect(second.id).toBe(first.id);
    expect(second.data).toEqual(first.data);
    expect((await shop.teamOrder(number)).messages).toMatchObject([{ state: "sent" }]);
    expect((await shop.teamOrder(number)).card.crmTrouble).toBeNull();
    await wait("1 day");
    await round();
    expect(crm.received).toHaveLength(2);
  });

  test("keeps the time of the click in every try", async () => {
    await unsure();
    await sql("UPDATE purchase_messages SET next_at = now()");
    await round();
    expect(crm.received[1]?.timestamp).toBe(crm.received[0]?.timestamp);
  });

  test("is asked for after 30 seconds, and then each time later, up to an hour", async () => {
    await unsure();
    const next = async () => {
      await sql("UPDATE purchase_messages SET next_at = now(), created_at = now() - interval '1 minute'");
      await round();
      return Math.round((await sql<{ s: number }>("SELECT extract(epoch FROM next_at - now())::float8 AS s FROM purchase_messages"))[0]?.s ?? 0);
    };
    const waits: number[] = [];
    for (let count = 0; count < 9; count++) waits.push(await next());
    for (const [index, seconds] of [30, 60, 120, 240, 480, 960, 1920, 3600, 3600].entries()) expect(Math.abs((waits[index] ?? 0) - seconds)).toBeLessThan(5);
  });

  test("goes on when the store stopped before the answer", async () => {
    const { number } = await unsure();
    await sql("UPDATE purchase_messages SET crm_outcome = 'asking', next_at = now()");
    crm.answer = 500;
    await round();
    expect((await shop.teamOrder(number)).messages).toMatchObject([{ state: "unsure" }]);
  });

  test.each<[string, Answered, object]>([
    ["429", 429, { outcome: "silent", asks: true, waits: true }],
    ["503", { status: 503, body: { error: "busy" } }, { outcome: "silent", asks: true, waits: true }],
    ["404", 404, { outcome: "silent", asks: true, waits: true }],
    ["a 200 that says nothing", { body: {} }, { outcome: "silent", asks: true, waits: true }],
    ["queued", { body: { status: "queued" } }, { outcome: "queued", asks: true, waits: true }],
    ["failed", { body: { status: "failed", error: "send_error" } }, { outcome: "failed", problem: "send_error", asks: false, waits: false }],
    ["a refusal", { status: 422, body: { error: "expired", message: "Tarde." } }, { outcome: "failed", problem: "expired", said: "Tarde.", asks: false, waits: false }],
    ["failed and unknown", { body: { status: "failed", error: "unknown" } }, { outcome: "unsure", asks: false, waits: false }],
  ])("asked again, %s says only what it can", async (_, answer, after) => {
    await unsure();
    await wait("31 seconds");
    crm.answer = answer;
    await round();
    expect(crm.received).toHaveLength(2);
    expect(await kept()).toMatchObject([after]);
  });

  test("that the CRM itself does not know is not one that did not leave", async () => {
    const { number, message } = await unsure({ body: { status: "failed", error: "unknown" } });
    expect(message).toMatchObject({ state: "unsure" });
    expect(await refused(number, "talk", { channel: "email" })).toEqual([409, "message_unsure"]);
  });

  test("is not asked for between the 10 minutes and the 16, when it could still leave late", async () => {
    const { number } = await unsure();
    await wait("11 minutes");
    await round();
    expect(crm.received).toHaveLength(1);
    await wait("4 minutes");
    await round();
    expect(crm.received).toHaveLength(1);
    await wait("90 seconds");
    crm.answer = { status: 422, body: { error: "expired" } };
    await round();
    expect(crm.received).toHaveLength(2);
    expect((await shop.teamOrder(number)).messages).toMatchObject([{ state: "failed", problem: "expired" }]);
  });

  test("is not repeated once what it asks for was done, or its time to pay ended", async () => {
    crm.answer = 0;
    const paid = await shop.order();
    await writes(paid.number, "pay");
    shop.gateway.last.payment.state = "paid";
    await shop.show(paid);
    const over = await shop.order({ email: "outra@example.com" });
    await writes(over.number, "pay");
    await sql("UPDATE orders SET expires_at = now() WHERE number = $1", [over.number]);
    await wait("31 seconds");
    await round();
    expect(crm.received).toHaveLength(2);
    // And it holds nothing: the next message is about something else.
    expect((await shop.teamOrder(paid.number)).messages).toMatchObject([{ state: "unsure", freeAt: null }]);
    expect((await shop.teamOrder(paid.number)).card.crmTrouble).toBeNull();
    crm.answer = { body: { status: "sent" } };
    expect(await writes(paid.number, "talk")).toMatchObject({ state: "sent" });
  });

  test("that an order is ready is not repeated once its preparation was taken back, or its customer gave up", async () => {
    crm.answer = 0;
    const orders = [];
    for (const email of ["a@example.com", "b@example.com"]) {
      const access = await shop.paidOrder({ email, delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } });
      await shop.teamOrder(access.number, "preparing", { started: true });
      await writes(access.number, "pickup");
      orders.push(access);
    }
    const [first, second] = orders;
    if (!first || !second) throw new Error("no orders");
    await shop.teamOrder(first.number, "preparing", { started: false });
    await shop.withdraw(second);
    await wait("31 seconds");
    await round();
    expect(crm.received).toHaveLength(2);
  });

  test("stays unknown after a day, and what it said goes away", async () => {
    await unsure();
    await wait("25 hours");
    await round();
    expect(crm.received).toHaveLength(1);
    expect(await kept()).toEqual([{ outcome: "unsure", problem: "", said: "", asks: false, waits: false }]);
  });

  test("stops being asked for when its person is erased", async () => {
    const { answered } = await sale();
    crm.answer = 0;
    await answered("link");
    await shop.order({ email: "ana@example.com" }).then(({ number }) => writes(number, "pay"));
    await forgetPerson(shop.database, "ana@example.com", true);
    await wait("1 minute");
    await round();
    expect(crm.received).toHaveLength(2);
    expect(await kept()).toMatchObject([{ asks: false, waits: false }, { asks: false, waits: false }]);
    await wait("16 minutes");
    await round();
    expect((await kept()).map(({ outcome }) => outcome)).toEqual(["unsure", "unsure"]);
  });

  test("lets no other go, by any way, before 16 minutes, and then only for who looked", async () => {
    const { number, message } = await unsure();
    const everyWay = async (more?: object) => {
      for (const channel of ["crm", "email", "whatsapp"]) expect(await refused(number, "talk", { channel, ...more })).toEqual([409, "message_unsure"]);
    };
    await everyWay();
    await everyWay({ despite: message.id });
    await wait("16 minutes");
    await everyWay();
    await everyWay({ despite: randomUUID() });
    crm.answer = { body: { status: "sent" } };
    expect(await writes(number, "talk", { despite: message.id })).toMatchObject({ state: "sent" });
    expect(await shop.count("purchase_messages")).toBe(2);
  });

  test("is not written again when it turned out to have left while the person looked", async () => {
    const { number, message } = await unsure();
    await wait("16 minutes");
    await shop.event("message.changed", { requestId: message.id, status: "sent" });
    expect(await refused(number, "talk", { despite: message.id })).toEqual([409, "message_sent"]);
    // And when a colleague already wrote another.
    await writes(number, "talk", { channel: "whatsapp" });
    expect(await refused(number, "talk", { despite: message.id })).toEqual([409, "message_sent"]);
    // One that did not leave is free, also when it came after the one that the person looked for.
    crm.answer = 0;
    const other = await writes(number, "talk");
    await shop.event("message.changed", { requestId: other.id, status: "failed", error: "send_error" });
    for (const despite of [message.id, other.id]) {
      crm.answer = 503;
      expect(await writes(number, "talk", { despite })).toMatchObject({ state: "failed" });
    }
    expect(await writes(number, "talk", { channel: "whatsapp", despite: message.id })).toMatchObject({ state: "sent" });
  });
});

describe("what the CRM tells of a message", () => {
  const steps: [string, [status: string, error: string | undefined, applied: boolean, state: string][]][] = [
    ["sent, twice", [["sent", undefined, true, "sent"], ["sent", undefined, false, "sent"]]],
    ["failed, and then sent", [["failed", "expired", true, "failed"], ["failed", "expired", false, "failed"], ["sent", undefined, true, "sent"]]],
    ["sent, and then failed", [["sent", undefined, true, "sent"], ["failed", "send_error", false, "sent"]]],
    ["unknown, and then failed", [["failed", "unknown", true, "unsure"], ["failed", "unknown", false, "unsure"], ["failed", "send_error", true, "failed"]]],
  ];
  test.each(steps)("%s", async (_, told) => {
    const { number } = await shop.paidOrder();
    crm.answer = { body: { status: "queued" } };
    const { id } = await writes(number, "talk");
    for (const [status, error, applied, state] of told) {
      expect(await shop.taken(shop.event("message.changed", { requestId: id, status, error }))).toEqual({ applied });
      expect((await shop.teamOrder(number)).messages).toMatchObject([{ state }]);
    }
  });

  test("may come before the answer to the request, and wins", async () => {
    const { number } = await shop.paidOrder();
    crm.answer = async ({ data }) => {
      await shop.event("message.changed", { requestId: data.requestId, status: "sent" });
      return { body: { status: "queued" } };
    };
    expect(await writes(number, "talk")).toMatchObject({ state: "sent" });
  });

  test("changes nothing of one that went another way", async () => {
    const { number } = await shop.paidOrder();
    const { id } = await writes(number, "talk", { channel: "whatsapp" });
    expect(await shop.taken(shop.event("message.changed", { requestId: id, status: "failed" }))).toEqual({ applied: false });
  });
});

describe("where it is off", () => {
  test("everything is as before, and nothing is asked", async () => {
    await shop.event("contact.changed", { ...ana, version: 1, conversationUrl: `http://${shop.store.crm?.host}/conversas/1`.replace("http:", "https:") });
    const { answered, card } = await sale({ linkSentAt: "2026-12-22T20:00:00Z" });
    shop.store.crm = null;
    expect(await card()).toMatchObject({ whatsappBy: "app", conversationUrl: null, crmTrouble: null, linkSentAt: null, crmSentAt: null });
    expect(await refusal(await answered("link"))).toEqual([409, "not_now"]);
    expect((await answered("link", { channel: "whatsapp" })).status).toBe(200);
    await work(shop.store, shop.integration);
    expect(crm.received).toEqual([]);
    expect(await readStatus(shop.store, shop.integration)).toMatchObject({ writes: false });
  });

  test("what had no end holds the purchase only while it could still leave", async () => {
    const { number } = await shop.paidOrder();
    crm.answer = 0;
    await writes(number, "talk");
    shop.store.crm = null;
    await round();
    expect(await kept()).toMatchObject([{ outcome: "silent", asks: true }]);
    expect(await refused(number, "talk", { channel: "email" })).toEqual([409, "message_unsure"]);
    await wait("17 minutes");
    await round();
    expect(crm.received).toHaveLength(1);
    expect(await kept()).toMatchObject([{ outcome: "unsure", asks: false, waits: false }]);
    // As it was before the CRM sent any.
    const { card, messages } = await shop.teamOrder(number);
    expect([card.crmTrouble, messages[0]?.freeAt]).toEqual([null, null]);
    expect(await writes(number, "talk", { channel: "email" })).toMatchObject({ state: "waiting" });
  });
});

describe("the conversation of a purchase", () => {
  const url = (path = "1", host = shop.store.crm?.host) => `https://${host}/conversas/${path}`;
  const contact = (changes: object = {}) => shop.event("contact.changed", { ...ana, version: 1, conversationUrl: url(), ...changes });
  const ofOrder = async (changes?: object) => (await shop.teamOrder((await shop.paidOrder({ ...changes })).number)).card.conversationUrl;

  test("is the one of who has its number", async () => {
    await contact({ whatsapp: "5548911112222" });
    expect(await ofOrder()).toBeNull();
    await contact({ version: 2, whatsapp: "5548999990000" });
    expect(await ofOrder({ whatsapp: "48 99999-0000" })).toBe(url());
  });

  test("is the one of its sale when nobody has its number", async () => {
    await contact({ whatsapp: null });
    await contact({ id: "ct_2", whatsapp: "5548999990000", conversationUrl: url("2") });
    const { card } = await sale();
    expect(await card()).toMatchObject({ conversationUrl: url() });
    await shop.event("sale.won", shop.won({ version: 4, contact: { ...ana, whatsapp: "5548999990000" } }));
    expect(await card()).toMatchObject({ conversationUrl: url("2") });
    // An address that cannot be shown does not hide the one that can.
    await contact({ id: "ct_2", version: 2, whatsapp: "5548999990000", conversationUrl: url("2", "outro.example.com") });
    expect(await card()).toMatchObject({ conversationUrl: url() });
  });

  test.each<[string, () => unknown]>([
    ["is at another address", () => contact({ version: 2, conversationUrl: url("1", "outro.example.com") })],
    ["was deleted", () => shop.event("contact.deleted", { id: "ct_1", version: 2, deleted: true })],
    ["was erased", () => sql("UPDATE contacts SET erased_at = now()")],
    ["is of another store", () => sql("UPDATE contacts SET test = NOT test")],
    ["has none", () => contact({ version: 2, conversationUrl: null })],
  ])("is not shown when its contact %s", async (_, change) => {
    await contact();
    const { card } = await sale();
    expect(await card()).toMatchObject({ conversationUrl: url() });
    await change();
    expect(await card()).toMatchObject({ conversationUrl: null });
  });
});

describe("a link that the CRM sent by itself", () => {
  const time = "2026-12-22T20:00:00.000Z";
  const seen = async (card: () => Promise<BoardCard | undefined>) => {
    const now = await card();
    return now?.kind === "sale" ? [now.linkSentAt, now.crmSentAt] : null;
  };

  test("counts as sent, until one of the store goes later", async () => {
    const { card, write } = await sale({ linkSentAt: time });
    expect(await seen(card)).toEqual([time, time]);
    const { messages } = await write("link");
    expect(await seen(card)).toEqual([messages[0]?.at, time]);
  });

  test.each<[string, Answered]>([
    ["did not leave", { status: 503, body: { error: "whatsapp_disconnected" } }],
    ["may not have left", { body: { status: "failed", error: "unknown" } }],
  ])("ends the warning of one of the store that %s before", async (_, answer) => {
    crm.answer = answer;
    const { card, write } = await sale();
    expect((await write("link")).card.crmTrouble).not.toBeNull();
    const sentAt = new Date(Date.now() + 1000).toISOString();
    await shop.event("sale.won", shop.won({ version: 4, contact: ana, linkSentAt: sentAt }));
    expect(await card()).toMatchObject({ linkSentAt: sentAt, crmTrouble: null });
  });

  test("does not count for a number that its customer no longer has", async () => {
    const { card } = await sale({ linkSentAt: time });
    const corrected = { ...ana, whatsapp: "5548999990000" };
    await shop.event("sale.won", shop.won({ version: 4, contact: corrected, linkSentAt: time }));
    expect(await seen(card)).toEqual([null, null]);
    const later = "2026-12-22T21:00:00.000Z";
    await shop.event("sale.won", shop.won({ version: 5, contact: corrected, linkSentAt: later }));
    expect(await seen(card)).toEqual([later, later]);
  });
});

test("a message of an order is read with it", async () => {
  const { number } = await shop.paidOrder();
  const after = (await (await shop.team(number, "messages", form("talk"))).json()) as TeamOrder;
  expect(after.messages).toHaveLength(1);
});
