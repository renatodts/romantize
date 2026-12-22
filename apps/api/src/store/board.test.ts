import type { BoardColumn, OrderAccess } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createTestStore, refusal } from "./store.testing.ts";
import { dueDay } from "./team-orders.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore({ stock: 50 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const pickup = { delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } };
const set = (change: string, { number }: OrderAccess) =>
  shop.database.query(`UPDATE orders SET ${change} WHERE number = $1`, [number]);
const ship = (access: OrderAccess) => shop.teamOrder(access.number, "sent", { carrier: "PAC", tracking: "" });
const take = async (id: string, changes: Record<string, unknown> = {}) =>
  (await shop.taken(shop.event("sale.won", shop.won({ id, ...changes })))).sale;
/** How the cards of a column are called, in their order. */
const inColumn = async (column: BoardColumn, show?: string) =>
  (await shop.board(show)).cards
    .filter((card) => card.column === column)
    .map((card) => (card.kind === "order" ? card.number : card.externalId));

/** Pays for a sale by its link, as its customer does. */
async function orderOf(link: string) {
  const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
  const response = await shop.saleCall(link, "/order", form);
  if (response.status !== 201) throw new Error(await response.text());
  return (await response.json()) as OrderAccess;
}

describe("the column", () => {
  test("follows an order from the payment to the end of the 7 days", async () => {
    const access = await shop.order();
    const column = async () => (await shop.teamOrder(access.number)).card.column;
    expect(await column()).toBe("customer");
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    expect(await column()).toBe("paid");
    await shop.teamOrder(access.number, "preparing", {});
    expect(await column()).toBe("preparing");
    await ship(access);
    expect(await column()).toBe("sent");
    await set("undelivered_at = now()", access);
    expect(await column()).toBe("sent");
    await shop.teamOrder(access.number, "delivered", {});
    expect(await column()).toBe("done");
    const deliveredAgo = (days: number) =>
      set(`delivered_at = ((now() AT TIME ZONE 'America/Sao_Paulo')::date - ${days} + time '09:00') AT TIME ZONE 'America/Sao_Paulo'`, access);
    await deliveredAgo(7);
    expect(await column()).toBe("done");
    await deliveredAgo(8);
    expect(await column()).toBeNull();
    expect(await inColumn("done")).toEqual([]);
    expect((await shop.list()).cards).toMatchObject([{ number: access.number, column: null }]);
  });

  test("keeps an order that has a label in preparation, and one that was picked up among the finished", async () => {
    const labelled = await shop.paidOrder();
    await shop.teamOrder(labelled.number, "label", { priceCents: 1700, invoiceKey: "" });
    // Buying the label of an order that nobody began to prepare does not move it.
    await shop.teamOrder(labelled.number, "preparing", {});
    const collected = await shop.paidOrder(pickup);
    await shop.teamOrder(collected.number, "delivered", {});
    expect(await inColumn("preparing")).toEqual([labelled.number]);
    expect(await inColumn("done")).toEqual([collected.number]);
  });

  test("keeps for a day an order that was not paid in time, unless its customer tried again", async () => {
    const access = await shop.order();
    await shop.database.query("UPDATE orders SET status = 'expired', expires_at = now() - interval '23 hours'");
    expect(await inColumn("customer")).toEqual([access.number]);
    const other = await shop.order({ email: "outra@example.com" });
    expect(await inColumn("customer")).toEqual([access.number, other.number]);
    const again = await shop.order({ email: "ANA@example.com" });
    expect(await inColumn("customer")).toEqual([other.number, again.number]);
    await set("email = 'nova@example.com'", again);
    expect(await inColumn("customer")).toEqual([access.number, other.number, again.number]);
    await set("expires_at = now() - interval '25 hours'", access);
    expect(await inColumn("customer")).toEqual([other.number, again.number]);
  });

  test("shows a sale until it becomes an order, which then stands for it", async () => {
    const { link } = await take("deal_1");
    expect(await inColumn("customer")).toEqual(["deal_1"]);
    const access = await orderOf(link);
    expect(await inColumn("customer")).toEqual([access.number]);
    expect((await shop.board()).cards).toMatchObject([{ sale: { externalId: "deal_1", changed: false } }]);
    // Not paid in time: the sale can still be completed, so it is what waits.
    await shop.database.query("UPDATE orders SET status = 'expired', expires_at = now() - interval '1 hour'");
    expect(await inColumn("customer")).toEqual(["deal_1"]);
    const paid = await orderOf(link);
    shop.gateway.last.payment.state = "paid";
    await shop.show(paid);
    expect((await shop.board()).cards).toMatchObject([{ kind: "order", number: paid.number, column: "paid" }]);
  });

  test("keeps a sale for 7 days after its link ended, and one whose money came for as long as it takes", async () => {
    await take("deal_1");
    await take("deal_2", { received: true, receivedCents: 6500 });
    const ago = (days: number) => shop.database.query(`UPDATE won_sales SET agreed_at = now() - interval '${days} days'`);
    await ago(36);
    expect((await shop.board()).cards).toMatchObject([
      { externalId: "deal_1", problem: "link_expired", alert: false },
      { externalId: "deal_2", problem: null },
    ]);
    await ago(38);
    expect(await inColumn("customer")).toEqual(["deal_2"]);
    expect((await shop.list("show=unpaid")).cards).toHaveLength(2);
  });
});

describe("Cancelamento", () => {
  test("has what was asked to cancel, and what a canceled purchase left to do", async () => {
    const asked = await shop.paidOrder();
    await shop.withdraw(asked);
    const parcel = await shop.paidOrder();
    await ship(parcel);
    await shop.teamOrder(parcel.number, "cancel", { stage: "sent" });
    const over = await shop.paidOrder();
    await shop.teamOrder(over.number, "cancel", { stage: "paid" });
    await take("deal_1", { received: true, receivedCents: 6500 });
    await take("deal_2");
    for (const id of ["deal_1", "deal_2"]) await shop.event("sale.lost", { id, version: 4 });

    const { cards, counts, waiting } = await shop.board();
    expect(cards).toMatchObject([
      { number: asked.number, askedAt: expect.stringMatching(/^20/) },
      { number: parcel.number, parcelOut: true },
      { externalId: "deal_1", problem: "refund_due" },
    ]);
    expect(cards.map(({ column }) => column)).toEqual(["canceling", "canceling", "canceling"]);
    expect(counts).toEqual({ canceling: 3, customer: 0, paid: 0, preparing: 0, sent: 0, done: 0 });
    expect(waiting).toBe(3);

    await shop.teamOrder(asked.number, "kept", {});
    await shop.teamOrder(parcel.number, "returned", {});
    await shop.teamSale(`${cards[2]?.id}/returned`);
    expect(await inColumn("canceling")).toEqual([]);
    expect(await inColumn("paid")).toEqual([asked.number]);
  });

  test("has a refund that a person has to make, and one that did not end in a day", async () => {
    shop.gateway.keeps = true;
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "cancel", { stage: "paid" });
    expect((await shop.board()).cards).toEqual([]);
    await shop.database.query("UPDATE refunds SET created_at = now() - interval '25 hours'");
    expect((await shop.board()).cards).toMatchObject([{ number, column: "canceling", refundLate: true, refundByHand: false, refundCents: 8390 }]);
    expect((await shop.board()).waiting).toBe(1);
    await shop.database.query("UPDATE refunds SET by_hand = true, cents = 8390");
    expect((await shop.board()).cards).toMatchObject([{ number, refundLate: false, refundByHand: true }]);
  });
});

describe("the order of a column", () => {
  test("is what needs someone first, and then the oldest", async () => {
    const orders: number[] = [];
    for (let i = 0; i < 4; i++) orders.push((await shop.paidOrder()).number);
    await shop.database.query("UPDATE orders SET stock_short = true WHERE number = $1", [orders[2]]);
    await shop.database.query("INSERT INTO shipments (order_id, provider, status, service, problem) SELECT id, 'melhor-envio', 'buying', 'PAC', 'sem saldo' FROM orders WHERE number = $1", [orders[3]]);
    expect(await inColumn("paid")).toEqual([orders[2], orders[3], orders[0], orders[1]]);

    await take("deal_1");
    await take("deal_2", { items: [{ variantId: await shop.size("clara-manha"), quantity: 1 }] });
    await shop.database.query("UPDATE product_sizes SET stock = 0 WHERE id = $1", [await shop.size("clara-manha")]);
    expect(await inColumn("customer")).toEqual(["deal_2", "deal_1"]);
    expect(await inColumn("customer", "problem")).toEqual(["deal_2"]);
    expect([(await shop.board()).problems, (await shop.board("site")).problems]).toEqual([3, 3]);
    expect(await inColumn("paid", "problem")).toEqual([orders[2], orders[3]]);
  });

  test("looks at a delivery that failed and at a sale that changed after it was paid", async () => {
    const calm = await shop.paidOrder();
    await ship(calm);
    const failed = await shop.paidOrder();
    await ship(failed);
    await set("undelivered_at = now()", failed);
    const { link } = await take("deal_1");
    const changed = await orderOf(link);
    shop.gateway.last.payment.state = "paid";
    await shop.show(changed);
    await take("deal_1", { version: 4, items: [{ variantId: shop.sizeId, quantity: 2 }] });
    await ship(changed);
    expect(await inColumn("sent")).toEqual([failed.number, changed.number, calm.number]);
    expect((await shop.teamOrder(changed.number)).card).toMatchObject({ alert: true, sale: { changed: true } });
  });

  test("brings 200 cards of a column, and counts all of them", async () => {
    await shop.paidOrder();
    await copies(204);
    const { cards, counts, waiting } = await shop.board();
    expect(cards).toHaveLength(200);
    expect(counts.paid).toBe(205);
    expect(waiting).toBe(205);
  });
});

/** Makes other orders like the last one. */
const copies = (many: number) =>
  shop.database.query(
    `INSERT INTO orders OVERRIDING SYSTEM VALUE SELECT (jsonb_populate_record(orders, jsonb_build_object('id', gen_random_uuid(),
       'number', 2000 + n, 'request_key', gen_random_uuid(), 'access_key', gen_random_uuid()::text))).*
     FROM orders, generate_series(1, $1::integer) AS n`,
    [many],
  );

test("the day to send skips the weekend, and starts at the day of the payment in São Paulo", async () => {
  // A Friday, a Saturday, a Sunday and a Monday.
  expect(dueDay("2026-12-18", 3)).toBe("2026-12-23");
  expect(dueDay("2026-12-19", 0)).toBe("2026-12-21");
  expect(dueDay("2026-12-20", 1)).toBe("2026-12-21");
  expect(dueDay("2026-12-21", 0)).toBe("2026-12-21");
  expect(dueDay("2026-12-21", 5)).toBe("2026-12-28");

  const access = await shop.paidOrder();
  const card = async () => (await shop.teamOrder(access.number)).card;
  // 23:30 of a Friday in São Paulo is already Saturday in UTC.
  await set("paid_at = '2026-12-19T02:30:00Z'", access);
  expect((await card()).dueDay).toBe("2026-12-23");
  await set("paid_at = '2020-01-03T12:00:00Z'", access);
  expect(await card()).toMatchObject({ dueDay: "2020-01-08", late: true });
  await shop.database.query("UPDATE store_settings SET preparation_days = NULL");
  expect(await card()).toMatchObject({ dueDay: null, late: false });
  await shop.database.query("UPDATE store_settings SET preparation_days = 3");
  await ship(access);
  expect(await card()).toMatchObject({ dueDay: null, late: false });
});

test("a card has what the team needs, never the CPF, and a link to pay only while it can be paid", async () => {
  const access = await shop.order();
  const [card] = (await shop.board()).cards;
  expect(card).toMatchObject({
    kind: "order",
    number: access.number,
    name: "Ana Souza",
    whatsapp: "5548936182576",
    email: "ana@example.com",
    items: [{ name: "Calma", size: "170 g", quantity: 1 }],
    totalCents: 8390,
    sale: null,
    dueDay: null,
    address: ["Avenida Paulista, 1000", "Bela Vista", "São Paulo, SP", "CEP 01310-100"],
    payLink: `https://loja.test/pedidos/${access.number}#${access.key}`,
  });
  expect(JSON.stringify([await shop.board(), await shop.list()])).not.toContain("52998224725");
  shop.gateway.card = { state: "open", problem: "" };
  await shop.pay(access);
  expect((await shop.board()).cards).toMatchObject([{ checking: true, payLink: null }]);
  await shop.database.query("UPDATE payments SET status = 'closed'");
  await shop.database.query("UPDATE orders SET status = 'expired', expires_at = now()");
  expect((await shop.board()).cards).toMatchObject([{ checking: false, payLink: null }]);
});

describe("the list", () => {
  test("has every purchase once, the newest first, 30 at a time", async () => {
    await shop.paidOrder();
    await copies(34);
    await take("deal_1");
    const { link } = await take("deal_2");
    await orderOf(link);
    const first = await shop.list();
    expect(first.more).toBe(true);
    expect(first.cards.slice(0, 2)).toMatchObject([{ kind: "order", column: "customer" }, { externalId: "deal_1" }]);
    expect(first.cards).toHaveLength(30);
    const next = await shop.list(`after=${first.cards.at(-1)?.id}`);
    expect(next.more).toBe(false);
    const all = [...first.cards, ...next.cards];
    expect(all).toHaveLength(37);
    expect(new Set(all.map(({ id }) => id)).size).toBe(37);
  });

  test("shows only what each filter says, and so does the board", async () => {
    const waiting = await shop.order();
    const paid = await shop.paidOrder();
    const collected = await shop.paidOrder(pickup);
    const delivered = await shop.paidOrder();
    await ship(delivered);
    await shop.teamOrder(delivered.number, "delivered", {});
    const canceled = await shop.paidOrder();
    await shop.teamOrder(canceled.number, "cancel", { stage: "paid" });
    const { link } = await take("deal_1");
    const bought = await orderOf(link);
    await take("deal_2");
    await take("deal_3");
    await shop.event("sale.lost", { id: "deal_3", version: 4 });
    const names = async (show: string) =>
      (await shop.list(`show=${show}`)).cards.map((card) => (card.kind === "order" ? card.number : card.externalId));
    expect(await names("todo")).toEqual([collected.number, paid.number]);
    expect(await names("pickup")).toEqual([collected.number]);
    expect(await names("crm")).toEqual(["deal_3", "deal_2", bought.number]);
    expect(await names("site")).toEqual([canceled, delivered, collected, paid, waiting].map(({ number }) => number));
    expect(await names("done")).toEqual([delivered.number]);
    expect(await names("canceled")).toEqual(["deal_3", canceled.number]);
    expect(await names("unpaid")).toEqual(["deal_2", bought.number, waiting.number]);
    expect(await names("problem")).toEqual([]);
    expect(await shop.board("crm")).toMatchObject({ counts: { customer: 2, paid: 0 }, waiting: 2 });
    expect(await inColumn("paid", "pickup")).toEqual([collected.number]);
    expect(await shop.board("site")).toMatchObject({ counts: { customer: 1, paid: 2, done: 1 } });
  });

  test("finds by number, name, email or WhatsApp, however it is typed, in every state", async () => {
    const ana = await shop.order({ name: "Ângela Conceição", email: "angela@example.com", whatsapp: "(11) 99999-0010" });
    const other = await shop.paidOrder({ name: "José 100% Lima" });
    await take("deal_1", { contact: { id: "ct_9", name: "Zoé Brandão", whatsapp: "5521988887777", email: null } });
    await shop.event("sale.lost", { id: "deal_1", version: 4 });
    const found = async (q: string, show = "") =>
      (await shop.list(new URLSearchParams({ q, show }).toString())).cards.map((card) =>
        card.kind === "order" ? card.number : card.externalId,
      );
    expect(await found("ANGELA")).toEqual([ana.number]);
    expect(await found("conceicao")).toEqual([ana.number]);
    expect(await found("josé", "canceled")).toEqual([other.number]);
    expect(await found("angela@")).toEqual([ana.number]);
    expect(await found(`#${other.number}`)).toEqual([other.number]);
    expect(await found("%")).toEqual([other.number]);
    expect(await found("_")).toEqual([]);
    expect(await found("(11) 99999-0010")).toEqual([ana.number]);
    expect(await found("+55 11 99999")).toEqual([ana.number]);
    expect(await found("zoe brandao")).toEqual(["deal_1"]);
    expect(await found("98888 7777")).toEqual(["deal_1"]);
    expect(await found("DEAL_1")).toEqual(["deal_1"]);
  });
});

test("a sale has its own address for the team, with who did what", async () => {
  await take("deal_1", { contact: { id: "ct_1", name: "Ana", whatsapp: "5548936182576", email: "ana@example.com" } });
  const [card] = (await shop.board()).cards;
  const read = async () => (await shop.panel.request(`/sales/${card?.id}`)).json();
  expect(await read()).toMatchObject({ card: { externalId: "deal_1", email: "ana@example.com", column: "customer" }, history: [] });
  const answer = await shop.teamSale(`${card?.id}/received`);
  expect(await answer.json()).toEqual(await read());
  expect(await read()).toMatchObject({ card: { received: true }, history: [{ by: "Bia", changes: [{ field: "received" }] }] });
  for (const wrong of ["1", "00000000-0000-0000-0000-000000000000"]) {
    expect(await refusal(await shop.panel.request(`/sales/${wrong}`))).toEqual([404, "not_found"]);
  }
});

test("the link to pay is not given once the time ended, or once the sale says that nobody should pay", async () => {
  await shop.order();
  const link = async () => (await shop.board()).cards.map((card) => card.kind === "order" && card.payLink);
  expect(await link()).toEqual([expect.stringContaining("/pedidos/1001#")]);
  await shop.database.query("UPDATE orders SET expires_at = now() - interval '1 second'");
  expect(await link()).toEqual([null]);

  await shop.database.query("UPDATE orders SET expires_at = now() + interval '1 hour'");
  await take("deal_1", {});
  await shop.database.query(`UPDATE orders SET sale_id = (SELECT id FROM won_sales)`);
  expect(await link()).toEqual([expect.stringContaining("/pedidos/1001#")]);
  for (const next of [{ lost: true }, { received: true }]) {
    await shop.database.query("UPDATE won_sales SET next = $1", [JSON.stringify(next)]);
    expect(await link()).toEqual([null]);
  }
});
