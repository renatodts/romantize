import { randomUUID } from "node:crypto";
import type { OrderAccess, TeamSaleDetail } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { forgetPerson } from "../integration/contacts.ts";
import { sendEmails } from "./outbox.ts";
import { createTestStore, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore({ stock: 50 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const sql = async (text: string) => (await shop.database.query(text)).rows;
/** The rest of the emails of an order are not looked at here. */
const onlyMessages = () => sql("DELETE FROM outbox_emails WHERE key NOT LIKE 'message:%'");
const real = () => sql("UPDATE outbox_emails SET test = false");
const form = (kind: string, changes: object = {}) => ({ id: randomUUID(), kind, channel: "email", text: "Olá, Ana! Tudo bem?", ...changes });
const write = ({ number }: OrderAccess, kind: string, changes?: object) => shop.teamOrder(number, "messages", form(kind, changes));
const refused = async ({ number }: OrderAccess, kind: string, changes?: object) =>
  refusal(await shop.team(number, "messages", form(kind, changes)));
const pickup = { delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } };

async function sale(contact: object = {}) {
  const { sale: found } = await shop.taken(
    shop.event("sale.won", shop.won({ contact: { id: "ct_1", name: "Ana Souza", whatsapp: "5548936182576", email: "ana@example.com", ...contact } })),
  );
  const card = async () => (await shop.board()).cards.find((one) => one.kind === "sale");
  const id = (await card())?.id ?? "";
  const writeTo = (kind: string, changes?: object) => shop.teamSale(`${id}/messages`, form(kind, changes));
  return { id, link: found.link, card, write: writeTo };
}

describe("a message by email", () => {
  test("leaves from the store with the text, the link and where to answer", async () => {
    const access = await shop.order();
    const after = await write(access, "pay", { text: "Olá, Ana!\nSeu pedido <b>está</b> reservado." });
    expect(after.messages).toMatchObject([{ kind: "pay", channel: "email", state: "waiting", by: "Bia" }]);
    await onlyMessages();
    await real();
    await sendEmails(shop.store);
    expect(shop.sent).toHaveLength(1);
    const [email] = shop.sent;
    expect(email).toMatchObject({ to: "ana@example.com", subject: expect.stringContaining(`Seu pedido ${access.number}`) });
    expect(email?.text).toContain("Olá, Ana!\nSeu pedido <b>está</b> reservado.");
    expect(email?.text).toContain(`Pagar o pedido: https://loja.test/pedidos/${access.number}#${access.key}`);
    expect(email?.html).toContain("&lt;b&gt;está&lt;/b&gt;");
    expect((await shop.teamOrder(access.number)).messages).toMatchObject([{ state: "sent" }]);
  });

  test("is one, however many times it is asked", async () => {
    const access = await shop.order();
    const same = { id: randomUUID() };
    await Promise.all([1, 2, 3].map(() => write(access, "pay", same)));
    expect(await shop.count("purchase_messages")).toBe(1);
    await onlyMessages();
    expect(await shop.count("outbox_emails")).toBe(1);
    // The same id for another order is a mistake, and not a message that was sent.
    expect(await refused(await shop.order({ email: "outra@example.com" }), "pay", same)).toEqual([400, "invalid", { id: "invalid" }]);
  });

  test("never leaves after ten minutes, and the card says that it did not", async () => {
    const access = await shop.paidOrder();
    await write(access, "talk");
    await onlyMessages();
    await real();
    const failing = { ...shop.store, sendEmail: () => Promise.reject(new Error("fora do ar")) };
    await sendEmails(failing);
    expect(await sql("SELECT outcome, next_at < now() + interval '3 minutes' AS soon FROM outbox_emails")).toEqual([{ outcome: null, soon: true }]);
    expect((await shop.teamOrder(access.number)).card.emailFailedAt).toBeNull();
    await sql("UPDATE outbox_emails SET next_at = now(), send_until = now()");
    await sendEmails(shop.store);
    expect(shop.sent).toEqual([]);
    const { card, messages } = await shop.teamOrder(access.number);
    expect(messages).toMatchObject([{ state: "failed" }]);
    expect(card.emailFailedAt).toBe(messages[0]?.at);
    // Another one that is on its way takes the warning away.
    await write(access, "talk", { channel: "whatsapp" });
    expect((await shop.teamOrder(access.number)).card.emailFailedAt).toBeNull();
  });

  test("tries for the last time when its time ends, and not after", async () => {
    await write(await shop.paidOrder(), "talk");
    await onlyMessages();
    await real();
    await sql("UPDATE outbox_emails SET attempts = 5, send_until = now() + interval '5 minutes'");
    await sendEmails({ ...shop.store, sendEmail: () => Promise.reject(new Error("fora do ar")) });
    expect(await sql("SELECT next_at = send_until AS at_the_end FROM outbox_emails")).toEqual([{ at_the_end: true }]);
  });

  test("of a test order stays here, when its customer is not of the team", async () => {
    const access = await shop.order();
    await write(access, "pay");
    await sendEmails(shop.store);
    expect((await shop.teamOrder(access.number)).messages).toMatchObject([{ state: "held" }]);
    expect((await shop.teamOrder(access.number)).card.emailFailedAt).toBeNull();
  });

  test("goes only to the one of the purchase, and never to one that came in the request", async () => {
    await write(await shop.order(), "pay", { to: "outro@example.com", recipient: "outro@example.com" });
    expect(await sql("SELECT recipient FROM purchase_messages")).toEqual([{ recipient: "ana@example.com" }]);
    await onlyMessages();
    expect(await sql("SELECT recipient FROM outbox_emails")).toEqual([{ recipient: "ana@example.com" }]);
  });

  test("needs a text that is not too long", async () => {
    const access = await shop.order();
    expect(await refused(access, "pay", { text: "  \n " })).toEqual([400, "invalid", { text: "required" }]);
    expect(await refused(access, "pay", { text: "a".repeat(2001) })).toEqual([400, "invalid", { text: "too_long" }]);
    expect(await refused(access, "pay", { id: "1", channel: "sms" })).toEqual([400, "invalid", { id: "invalid", channel: "invalid" }]);
    expect(await refused(access, "outra")).toEqual([400, "invalid", { kind: "invalid" }]);
    expect(await shop.count("purchase_messages")).toBe(0);
  });
});

describe("a reminder to pay", () => {
  const queued = async () => {
    const access = await shop.order();
    await write(access, "pay");
    await onlyMessages();
    await real();
    return access;
  };
  const outcome = async () => (await sql("SELECT outcome FROM outbox_emails WHERE key LIKE 'message:%'"))[0];

  test("does not leave once the order was paid", async () => {
    const access = await queued();
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    await onlyMessages();
    await sendEmails(shop.store);
    expect(shop.sent).toEqual([]);
    expect(await outcome()).toEqual({ outcome: "dropped" });
    expect((await shop.teamOrder(access.number)).messages).toMatchObject([{ state: "dropped" }]);
    // And cannot be written any more, by whatever way.
    for (const channel of ["email", "whatsapp"]) expect(await refused(access, "pay", { channel })).toEqual([409, "not_now"]);
    expect(await shop.count("purchase_messages")).toBe(1);
  });

  test("does not leave after the time to pay, even inside the ten minutes", async () => {
    const access = await shop.order();
    await sql("UPDATE orders SET expires_at = now() + interval '2 minutes'");
    await write(access, "pay");
    expect(await sql("SELECT send_until = expires_at AS same FROM outbox_emails, orders WHERE key LIKE 'message:%'")).toEqual([{ same: true }]);
  });
});

test("an email about what an order or a sale no longer is does not leave", async () => {
  const outcomes = async () => {
    await onlyMessages();
    await real();
    await sendEmails(shop.store);
    return (await sql("SELECT outcome FROM outbox_emails ORDER BY created_at")).map(({ outcome }) => outcome);
  };
  const collected = await shop.paidOrder(pickup);
  await shop.teamOrder(collected.number, "preparing", {});
  await write(collected, "pickup");
  await shop.teamOrder(collected.number, "cancel", { stage: "preparing" });
  // The customer completed it, and still has to pay.
  const { link, write: writeTo } = await sale();
  await writeTo("link");
  const { items, ...body } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
  expect((await shop.saleCall(link, "/order", body)).status).toBe(201);
  expect(await outcomes()).toEqual(["dropped", "dropped"]);
  // A conversation goes on whatever happened with the order.
  await write(collected, "talk");
  expect((await outcomes()).at(-1)).toBe("sent");
});

test("each situation takes only its message, or one that starts a conversation", async () => {
  const waiting = await shop.order();
  expect(await refused(waiting, "sent")).toEqual([409, "not_now"]);
  await write(waiting, "talk");
  await sql("UPDATE orders SET status = 'expired', expires_at = now() - interval '1 hour'");
  await write(waiting, "expired");
  expect(await refused(waiting, "pay")).toEqual([409, "not_now"]);

  const collected = await shop.paidOrder({ ...pickup, email: "b@example.com" });
  expect(await refused(collected, "pickup")).toEqual([409, "not_now"]);
  await shop.teamOrder(collected.number, "preparing", {});
  await write(collected, "pickup");

  const sent = await shop.paidOrder({ email: "c@example.com" });
  await shop.teamOrder(sent.number, "sent", { carrier: "PAC", tracking: "" });
  await write(sent, "sent");
  const [email] = await sql("SELECT text FROM outbox_emails WHERE key LIKE 'message:%' ORDER BY created_at DESC LIMIT 1");
  expect(email).toMatchObject({ text: expect.stringContaining(`Acompanhar o pedido: https://loja.test/pedidos/${sent.number}#${sent.key}`) });
  await sql(`UPDATE orders SET undelivered_at = now() WHERE number = ${sent.number}`);
  await write(sent, "undelivered");
  expect(await refused(sent, "sent")).toEqual([409, "not_now"]);
  // Nothing of the store goes on while its customer waits to cancel.
  await shop.withdraw(sent);
  expect(await refused(sent, "undelivered")).toEqual([409, "not_now"]);
  await write(sent, "talk");
});

describe("a message by WhatsApp", () => {
  test("is recorded, without its text, and taken back when it was not sent", async () => {
    const access = await shop.paidOrder();
    const before = await shop.count("outbox_emails");
    const { messages } = await write(access, "talk", { channel: "whatsapp" });
    expect(messages).toMatchObject([{ channel: "whatsapp", state: "sent" }]);
    expect(await shop.count("outbox_emails")).toBe(before);
    const id = messages[0]?.id ?? "";
    const forget = (one: string) => shop.panel.request(`/messages/${one}`, { method: "DELETE" });
    expect((await forget(id)).status).toBe(200);
    expect((await shop.teamOrder(access.number)).messages).toEqual([]);
    expect(await refusal(await forget(id))).toEqual([404, "not_found"]);
    expect(await refusal(await forget("x"))).toEqual([404, "not_found"]);
    const [byEmail] = (await write(access, "talk")).messages;
    expect(await refusal(await forget(byEmail?.id ?? ""))).toEqual([409, "not_now"]);
  });

  test("needs a number", async () => {
    const { write: writeTo } = await sale({ whatsapp: "" });
    expect(await refusal(await writeTo("link", { channel: "whatsapp" }))).toEqual([409, "not_now"]);
  });
});

describe("the link of a sale", () => {
  test("is told on its card, and stays in the history of its order", async () => {
    const { id, link, card, write: writeTo } = await sale();
    expect(await card()).toMatchObject({ linkSentAt: null });
    const { messages } = (await (await writeTo("link", { channel: "whatsapp" })).json()) as TeamSaleDetail;
    expect(await card()).toMatchObject({ linkSentAt: messages[0]?.at });
    // Another conversation is not the link.
    await sql("UPDATE purchase_messages SET created_at = created_at - interval '1 hour'");
    const sentAt = new Date(Date.parse(messages[0]?.at ?? "") - 3_600_000).toISOString();
    await writeTo("talk", { channel: "whatsapp" });
    expect(await card()).toMatchObject({ linkSentAt: sentAt });

    const { items, ...body } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
    const access = (await (await shop.saleCall(link, "/order", body)).json()) as OrderAccess;
    expect((await shop.teamOrder(access.number)).messages.map(({ kind }) => kind)).toEqual(["talk", "link"]);
    expect(await refusal(await shop.teamSale(`${id}/messages`, form("link")))).toEqual([409, "not_now"]);
  });

  test("does not count once the number or the email of its customer is another", async () => {
    const { card, write: writeTo } = await sale();
    await writeTo("link", { channel: "whatsapp" });
    const contact = { id: "ct_1", name: "Ana Souza", whatsapp: "5548999990000", email: "ana@example.com" };
    await shop.taken(shop.event("sale.won", shop.won({ version: 4, contact })));
    expect(await card()).toMatchObject({ whatsapp: "5548999990000", linkSentAt: null });
    await writeTo("link", { channel: "email" });
    expect(await card()).toMatchObject({ linkSentAt: expect.any(String) });
  });

  test("does not leave once the sale was lost, and has no address once its person was erased", async () => {
    const { write: writeTo } = await sale();
    await writeTo("link");
    await onlyMessages();
    await real();
    await shop.database.transaction((queries) => forgetPerson(queries, "ana@example.com", true));
    expect(await sql("SELECT recipient FROM purchase_messages")).toEqual([{ recipient: "" }]);
    await sendEmails(shop.store);
    expect(shop.sent).toEqual([]);
    expect(await sql("SELECT outcome FROM outbox_emails")).toEqual([{ outcome: "dropped" }]);
    expect(await refusal(await writeTo("talk"))).toEqual([409, "not_now"]);
  });
});
