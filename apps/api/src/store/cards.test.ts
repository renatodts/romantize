import type { Catalog, Order } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createApi } from "../app.ts";
import { ServiceError } from "./outside.ts";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore();
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const withCard = () => shop.order({ payment: "card" });
const answer = async (response: Response | Promise<Response>) => (await (await response).json()) as Order;
const payments = async () =>
  (await shop.database.query("SELECT method, status, problem, installments FROM payments ORDER BY created_at")).rows;
const status = async () => (await shop.database.query("SELECT status FROM orders")).rows[0]?.status;
/** Puts the attempt in the past, as if this long had gone by without an answer. */
const later = (interval: string) =>
  shop.database.query(
    `UPDATE payments SET created_at = now() - interval '${interval}', checked_at = now() - interval '${interval}'`,
  );

test("an order that will be paid by card asks for no Pix, and waits for the card", async () => {
  const order = await shop.show(await withCard());
  expect(shop.gateway.requests).toEqual([]);
  expect(order).toMatchObject({ status: "awaiting_payment", pix: null, payment: null, card: null });
});

test("an approved card pays the order, with its installments and interest", async () => {
  const order = await answer(shop.pay(await withCard()));
  expect(order).toMatchObject({
    status: "paid",
    totalCents: 8390,
    payment: "card",
    card: { state: "paid", installments: 3, chargedCents: 8590 },
  });
  expect(shop.gateway.charges).toMatchObject([{ cents: 8390, method: "visa", type: "credit_card", installments: 3 }]);
  const { rows } = await shop.database.query<{ text: string }>("SELECT text FROM outbox_emails WHERE key LIKE 'order-paid%'");
  expect(rows).toHaveLength(2);
  for (const { text } of rows) expect(text).toContain("cartão em 3 vezes, R$ 85,90 no total");
});

test("nothing of the card is stored or logged", async () => {
  await shop.pay(await withCard());
  const { rows } = await shop.database.query("SELECT * FROM payments, orders");
  expect(JSON.stringify(rows)).not.toContain("9f1c2ab3");
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("9f1c2ab3");
});

test.each([
  ["the number of a card", { token: "4235647728025682" }, "token"],
  ["a number with dashes", { token: "4235-6477-2802-5682" }, "token"],
  ["no token", { token: undefined }, "token"],
  ["another type", { type: "ticket" }, "type"],
  ["no brand", { method: "" }, "method"],
  ["13 installments", { installments: 13 }, "installments"],
  ["no installment", { installments: 0 }, "installments"],
  ["installments as text", { installments: "3" }, "installments"],
])("%s is refused before anything is stored", async (_, changes, field) => {
  expect(await refusal(await shop.pay(await withCard(), changes))).toEqual([400, "invalid", { [field]: "invalid" }]);
  expect(await shop.count("payments")).toBe(0);
});

test("a refused card says why, keeps the units, and another one can pay", async () => {
  const access = await withCard();
  shop.gateway.card = { state: "closed", problem: "insufficient_amount" };
  expect(await answer(shop.pay(access))).toMatchObject({
    status: "awaiting_payment",
    card: { state: "refused", problem: "insufficient_amount" },
  });
  shop.gateway.card = { state: "paid", problem: "" };
  expect((await answer(shop.pay(access))).status).toBe("paid");
  const [first, second] = shop.gateway.charges;
  expect(first?.reference).not.toBe(second?.reference);
});

test("after five refused cards only the Pix remains", async () => {
  const access = await withCard();
  shop.gateway.card = { state: "closed", problem: "card_disabled" };
  for (let i = 0; i < 5; i++) expect((await shop.pay(access)).status).toBe(200);
  expect(await refusal(await shop.pay(access))).toEqual([409, "too_many_cards"]);
  expect(shop.gateway.charges).toHaveLength(5);
  const again = await shop.post(`/orders/${access.number}/payment`, {}, { "x-order-key": access.key });
  expect(((await again.json()) as Order).pix).not.toBeNull();
  // Refused now without ending the Pix.
  expect(await refusal(await shop.pay(access))).toEqual([409, "too_many_cards"]);
  expect(shop.gateway.canceled).toEqual([]);
});

test("one address sends ten cards an hour at most", async () => {
  const access = await withCard();
  for (let i = 0; i < 10; i++) expect((await shop.pay(access, { token: "" })).status).toBe(400);
  expect((await shop.pay(access)).status).toBe(429);
});

describe("beside a Pix", () => {
  test("the Pix ends before the card is charged", async () => {
    const access = await shop.order();
    const pix = shop.gateway.last.id;
    expect(await answer(shop.pay(access))).toMatchObject({ status: "paid", payment: "card" });
    expect(shop.gateway.canceled).toEqual([pix]);
    expect(await payments()).toMatchObject([{ method: "pix", status: "closed" }, { method: "card", status: "paid" }]);
  });

  test("a Pix paid meanwhile pays, and the card is not charged", async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    expect(await answer(shop.pay(access))).toMatchObject({ status: "paid", payment: "pix" });
    expect(shop.gateway.charges).toEqual([]);
  });

  test("a Pix that could not be ended leaves the card alone", async () => {
    const access = await shop.order();
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    expect(await refusal(await shop.pay(access))).toEqual([503, "unavailable"]);
    expect(shop.gateway.charges).toEqual([]);
  });
});

describe("a charge without an answer", () => {
  test.each([
    ["silence", new ServiceError("Mercado Pago", 0), true],
    ["a timeout", new ServiceError("Mercado Pago", 408), true],
    ["a used key", new ServiceError("Mercado Pago", 409, "idempotency_key_already_used"), true],
    ["a locked key", new ServiceError("Mercado Pago", 423), true],
    ["an internal error", new ServiceError("Mercado Pago", 500), true],
    ["a bad request", new ServiceError("Mercado Pago", 400), false],
    ["a bad credential", new ServiceError("Mercado Pago", 401), false],
    ["too many requests", new ServiceError("Mercado Pago", 429), false],
    ["a broken key", new ServiceError("Mercado Pago", 500, "idempotency_validation_failed"), false],
  ])("after %s", async (_, error, unknown) => {
    const access = await withCard();
    shop.gateway.error = error;
    expect((await answer(shop.pay(access))).card?.state).toBe(unknown ? "checking" : "refused");
  });

  test("is never sent again, and is found by its reference", async () => {
    const access = await withCard();
    shop.gateway.loses = true;
    expect((await answer(shop.pay(access))).card?.state).toBe("checking");
    // Another card, or a Pix, waits for it.
    expect((await answer(shop.pay(access))).card?.state).toBe("checking");
    const pix = await shop.post(`/orders/${access.number}/payment`, {}, { "x-order-key": access.key });
    expect(await refusal(pix)).toEqual([409, "card_checking"]);
    expect((await shop.show(access)).status).toBe("paid");
    expect(shop.gateway.charges).toHaveLength(1);
  });

  test("ends after five minutes without a trace, and another card can be tried", async () => {
    const access = await withCard();
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await shop.pay(access);
    shop.gateway.error = null;
    await later("4 minutes");
    expect((await shop.show(access)).card?.state).toBe("checking");
    await later("6 minutes");
    expect((await shop.show(access)).card).toMatchObject({ state: "refused", problem: "not_made" });
    expect((await answer(shop.pay(access))).status).toBe("paid");
  });

  test("goes on being checked while the search does not answer, and its order does not expire", async () => {
    const access = await withCard();
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await shop.pay(access);
    await later("2 hours");
    await shop.expire();
    await tendOrders(shop.store);
    expect(await status()).toBe("awaiting_payment");
    expect((await shop.show(access)).card?.state).toBe("checking");
    await later("25 hours");
    await tendOrders(shop.store);
    expect(await payments()).toMatchObject([{ status: "closed" }]);
    expect(await status()).toBe("expired");
  });

  test("that shows up later is found by the job within a day", async () => {
    const access = await withCard();
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await shop.pay(access);
    shop.gateway.error = null;
    await later("6 minutes");
    await shop.show(access);
    const { reference = "", cents = 0 } = shop.gateway.charges[0] ?? {};
    const late = { id: "ORD-LATE", state: "paid" as const, reference, cents, chargedCents: cents, problem: "" };
    shop.gateway.payments.set("ORD-LATE", late);
    await later("2 hours");
    await tendOrders(shop.store);
    expect(await status()).toBe("paid");
  });

  test("is found by its notice, even after the search was given up", async () => {
    const access = await withCard();
    shop.gateway.loses = true;
    await shop.pay(access);
    await shop.database.query("UPDATE payments SET status = 'closed', created_at = now() - interval '3 days'");
    await shop.notice(shop.gateway.last.id);
    expect(await status()).toBe("paid");
  });
});

test("two charges at once make one payment", async () => {
  const access = await withCard();
  const both = await Promise.all([answer(shop.pay(access)), answer(shop.pay(access))]);
  expect(shop.gateway.charges).toHaveLength(1);
  expect(both.map(({ payment }) => payment)).toEqual(["card", "card"]);
  expect((await shop.show(access)).status).toBe("paid");
});

test("a card in review holds the order past its hour, and is not called off", async () => {
  const access = await withCard();
  shop.gateway.card = { state: "open", problem: "" };
  expect((await answer(shop.pay(access))).card?.state).toBe("checking");
  await shop.expire();
  await tendOrders(shop.store);
  expect([await status(), shop.gateway.canceled]).toEqual(["awaiting_payment", []]);
  shop.gateway.last.payment.state = "closed";
  shop.gateway.last.payment.problem = "high_risk";
  await tendOrders(shop.store);
  expect(await status()).toBe("expired");
  expect(await payments()).toMatchObject([{ status: "closed", problem: "high_risk" }]);
});

test("a card of another order does not pay this one", async () => {
  const access = await withCard();
  shop.gateway.loses = true;
  await shop.pay(access);
  shop.gateway.last.payment.cents = 1;
  expect(await shop.show(access)).toMatchObject({ status: "awaiting_payment", card: { state: "refused" } });
});

test("a store without a card form offers none and takes none", async () => {
  shop.store.cards = null;
  shop.api = createApi(shop.database, { store: shop.store });
  const { store } = (await (await shop.api.request("/api/catalog")).json()) as Catalog;
  expect(store).toMatchObject({ selling: true, cards: null });
  expect(await refusal(await shop.post("/orders", shop.form({ payment: "card" })))).toEqual([
    400,
    "invalid",
    { payment: "invalid" },
  ]);
});

test("the same request with another way to pay is the same order", async () => {
  const form = shop.form();
  const first = await (await shop.post("/orders", form)).json();
  expect(await (await shop.post("/orders", { ...form, payment: "card" })).json()).toEqual(first);
});

test("an order by card gets an email with its link at once, and the code if it changes to Pix", async () => {
  const access = await shop.order({ payment: "card" });
  const emails = async () =>
    (await shop.database.query("SELECT split_part(key, ':', 1) AS key, text FROM outbox_emails ORDER BY key")).rows;
  expect(await emails()).toEqual([{ key: "order-received-card", text: expect.stringContaining(`#${access.key}`) }]);
  await shop.post(`/orders/${access.number}/payment`, {}, { "x-order-key": access.key });
  const [pix] = await emails();
  expect(pix).toEqual({ key: "order-received", text: expect.stringContaining("copia e cola") });
});
