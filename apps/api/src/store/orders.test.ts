import { randomUUID } from "node:crypto";
import type { Catalog, ShippingQuote } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createApi } from "../app.ts";
import { sendEmails } from "./outbox.ts";
import { tendOrders } from "./tending.ts";
import { ServiceError } from "./outside.ts";
import { createTestStore, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore();
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const calma = async () => {
  const { store, products } = (await (await shop.api.request("/api/catalog")).json()) as Catalog;
  const sizes = products.find(({ slug }) => slug === "calma")?.sizes;
  return { selling: store.selling, sale: sizes?.find(({ id }) => id === shop.sizeId)?.sale };
};
const stock = async () =>
  (await shop.database.query("SELECT stock FROM product_sizes WHERE id = $1", [shop.sizeId])).rows[0]?.stock;
const past = (interval?: string) => shop.expire(interval);
const notice = (...args: Parameters<typeof shop.notice>) => shop.notice(...args);

describe("what can be bought", () => {
  test("a size is on sale only while everything it needs is there", async () => {
    expect(await calma()).toEqual({ selling: true, sale: "open" });
    await shop.database.query("UPDATE product_sizes SET stock = 0");
    expect((await calma()).sale).toBe("sold_out");
    await shop.database.query("UPDATE product_sizes SET height_cm = NULL");
    expect((await calma()).sale).toBe("off");
    expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([409, "not_for_sale"]);
  });

  test("nothing is on sale without company data, or with the store off", async () => {
    await shop.database.query("UPDATE store_settings SET cnpj = ''");
    expect(await calma()).toEqual({ selling: false, sale: "off" });
    expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([409, "not_for_sale"]);
    await shop.database.query("UPDATE store_settings SET cnpj = '11222333000181'");
    shop.api = createApi(shop.database);
    expect(await calma()).toEqual({ selling: false, sale: "off" });
    expect(await refusal(await shop.api.request("/api/orders/1001"))).toEqual([503, "store_off"]);
  });

  test("a candle taken off the site cannot be ordered", async () => {
    await shop.database.query("UPDATE products SET published = false WHERE slug = 'calma'");
    expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([409, "not_for_sale"]);
  });
});

describe("shipping", () => {
  const quote = (cep: string, items: unknown = [{ sizeId: shop.sizeId, quantity: 1 }]) =>
    shop.post("/shipping/quotes", { items, cep });

  test("lists the options from the cheapest, with the preparation in the days", async () => {
    const answer = (await (await quote("01310-100")).json()) as ShippingQuote;
    expect(answer).toEqual({
      itemsCents: 6500,
      options: [
        { id: "1", name: "Correios PAC", priceCents: 1890, days: 8 },
        { id: "2", name: "Correios SEDEX", priceCents: 3250, days: 5 },
      ],
    });
  });

  test("says why there is no price, and never makes one up", async () => {
    expect(await refusal(await quote("123"))).toEqual([400, "invalid", { cep: "invalid" }]);
    shop.carriers.options = [];
    expect(await refusal(await quote("01310100"))).toEqual([422, "no_shipping"]);
    shop.store.quoteShipping = () => Promise.reject(new ServiceError("Melhor Envio", 401));
    shop.api = createApi(shop.database, { store: shop.store });
    expect(await refusal(await quote("01310100"))).toEqual([503, "unavailable"]);
  });

  test("a CEP fills in the address, or does not exist", async () => {
    expect(await (await shop.api.request("/api/cep/01310-100")).json()).toMatchObject({ city: "São Paulo" });
    expect(await refusal(await shop.api.request("/api/cep/99999999"))).toEqual([404, "not_found"]);
    expect(await refusal(await shop.api.request("/api/cep/abc"))).toEqual([400, "invalid", { cep: "invalid" }]);
  });
});

describe("making an order", () => {
  test("keeps what was bought, and answers with a Pix for the total", async () => {
    const access = await shop.order();
    expect(access.number).toBe(1001);
    expect(access.key).toMatch(/^[\w-]{43}$/);
    const order = await shop.show(access);
    expect(order).toMatchObject({
      number: 1001,
      test: true,
      status: "awaiting_payment",
      email: "ana@example.com",
      items: [{ name: "Calma", size: "170 g", priceCents: 6500, quantity: 1 }],
      totalCents: 8390,
      shipping: { name: "Correios PAC", days: 8 },
      address: ["Avenida Paulista, 1000", "Bela Vista", "São Paulo, SP", "CEP 01310-100"],
      pix: { code: `code-${shop.gateway.requests[0]?.key}` },
    });
    expect(order.pix?.secondsLeft).toBeGreaterThan(3500);
    expect(JSON.stringify(order)).not.toContain("52998224725");
    expect(shop.gateway.requests).toMatchObject([{ cents: 8390 }]);

    await shop.database.query("UPDATE product_sizes SET price_cents = 9900");
    expect((await shop.show(access)).totalCents).toBe(8390);
  });

  test.each([
    ["a price that changed", { expected: { itemsCents: 6000, shippingCents: 1890 } }],
    ["a shipping price that changed", { expected: { itemsCents: 6500, shippingCents: 1500 } }],
    ["a service that is gone", { shippingId: "9" }],
    ["no prices at all", { expected: null }],
  ])("refuses %s, and makes no order", async (_, changes) => {
    expect(await refusal(await shop.post("/orders", shop.form(changes)))).toEqual([409, "price_changed"]);
    expect(await shop.count("orders")).toBe(0);
  });

  test("names each field that is empty or wrong", async () => {
    const form = shop.form({
      name: " ",
      email: "ana@",
      cpf: "111.111.111-11",
      whatsapp: "123",
      street: "a".repeat(121),
      complement: "",
    });
    expect(await refusal(await shop.post("/orders", form))).toEqual([
      400,
      "invalid",
      { name: "required", email: "invalid", cpf: "invalid", whatsapp: "invalid", street: "too_long" },
    ]);
    expect((await shop.post("/orders", shop.form({ whatsapp: "48 3222-1111", cpf: "52998224725" }))).status).toBe(201);
  });

  test("the same request makes one order, even twice at once", async () => {
    const form = shop.form();
    const answers = await Promise.all([shop.post("/orders", form), shop.post("/orders", form)]);
    const [first, second] = await Promise.all(answers.map((answer) => answer.json()));
    expect(first).toEqual(second);
    expect(await (await shop.post("/orders", form)).json()).toEqual(first);
    expect(await shop.count("orders")).toBe(1);
    expect(new Set(shop.gateway.requests.map(({ key }) => key)).size).toBe(1);
  });

  test("a request key does not carry another order, or one that is over", async () => {
    const form = shop.form();
    await shop.post("/orders", form);
    expect(await refusal(await shop.post("/orders", { ...form, number: "2000" }))).toEqual([409, "request_reused"]);
    await past();
    await tendOrders(shop.store);
    expect(await refusal(await shop.post("/orders", form))).toEqual([409, "request_reused"]);
  });

  test("the last unit goes to one order, and comes back when that order ends", async () => {
    shop = await createTestStore({ stock: 1 });
    const answers = await Promise.all([shop.post("/orders", shop.form()), shop.post("/orders", shop.form())]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await calma()).sale).toBe("sold_out");
    expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([409, "sold_out"]);
    await past();
    await tendOrders(shop.store);
    expect((await calma()).sale).toBe("open");
  });
});

describe("several candles", () => {
  const two = async () => [
    { sizeId: shop.sizeId, quantity: 2 },
    { sizeId: await shop.size("clara-manha", "100 g"), quantity: 1 },
  ];
  const expected = { itemsCents: 18000, shippingCents: 1890 };

  test("go in one quote and in one order, with the total of all", async () => {
    const items = await two();
    const answer = await shop.post("/shipping/quotes", { items, cep: "01310100" });
    expect(await answer.json()).toMatchObject({ itemsCents: 18000 });
    expect(shop.carriers.asked).toHaveLength(1);
    expect(shop.carriers.asked[0]?.items).toHaveLength(2);
    expect(shop.carriers.asked[0]?.items).toContainEqual(
      expect.objectContaining({ sizeId: shop.sizeId, quantity: 2, priceCents: 6500, weightG: 400 }),
    );
    const order = await shop.show(await shop.order({ items, expected }));
    expect(order.items).toEqual([
      { name: "Calma", size: "170 g", priceCents: 6500, quantity: 2 },
      { name: "Clara Manhã", size: "100 g", priceCents: 5000, quantity: 1 },
    ]);
    expect(order).toMatchObject({ itemsCents: 18000, totalCents: 19890 });
  });

  test("one size without enough units refuses all of them, and holds none", async () => {
    const items = await two();
    await shop.database.query("UPDATE product_sizes SET stock = 1 WHERE id = $1", [shop.sizeId]);
    expect(await refusal(await shop.post("/orders", shop.form({ items, expected })))).toEqual([409, "sold_out"]);
    expect(await refusal(await shop.post("/shipping/quotes", { items, cep: "01310100" }))).toEqual([409, "sold_out"]);
    expect(await shop.count("orders")).toBe(0);
    expect((await shop.post("/orders", shop.form())).status).toBe(201);
  });

  test("two orders of the last units, listed in opposite ways, make one order", async () => {
    shop = await createTestStore({ stock: 1 });
    const items = (await two()).map(({ sizeId }) => ({ sizeId, quantity: 1 }));
    const changes = { items, expected: { itemsCents: 11500, shippingCents: 1890 } };
    const answers = await Promise.all([
      shop.post("/orders", shop.form(changes)),
      shop.post("/orders", shop.form({ ...changes, items: [...items].reverse() })),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  test("the same bag in another order is the same request", async () => {
    const items = await two();
    const form = shop.form({ items, expected });
    const first = await (await shop.post("/orders", form)).json();
    expect(await (await shop.post("/orders", { ...form, items: [...items].reverse() })).json()).toEqual(first);
  });

  test("the total is what counts, and the prices are those of today", async () => {
    const items = (await two()).map(({ sizeId }) => ({ sizeId, quantity: 1 }));
    await shop.database.query("UPDATE product_sizes SET price_cents = price_cents + 100 WHERE id = $1", [items[0]?.sizeId]);
    await shop.database.query("UPDATE product_sizes SET price_cents = price_cents - 100 WHERE id = $1", [items[1]?.sizeId]);
    const order = await shop.show(await shop.order({ items, expected: { itemsCents: 11500, shippingCents: 1890 } }));
    expect(order.items.map(({ priceCents }) => priceCents)).toEqual([6600, 4900]);
  });

  test("the catalog says how many can be bought, up to 10, without the ones held", async () => {
    const available = async () => {
      const { products } = (await (await shop.api.request("/api/catalog")).json()) as Catalog;
      return products.flatMap(({ sizes }) => sizes).find(({ id }) => id === shop.sizeId)?.available;
    };
    expect(await available()).toBe(2);
    await shop.order();
    expect(await available()).toBe(1);
    await shop.database.query("UPDATE product_sizes SET stock = 50");
    expect(await available()).toBe(10);
    await shop.database.query("UPDATE store_settings SET cnpj = ''");
    expect(await available()).toBe(0);
  });

  test.each([
    ["no list", () => undefined],
    ["an empty list", () => []],
    ["something else", () => [null]],
    ["a size twice", (id: string) => [{ sizeId: id, quantity: 1 }, { sizeId: id, quantity: 1 }]],
    ["no unit", (id: string) => [{ sizeId: id, quantity: 0 }]],
    ["11 units", (id: string) => [{ sizeId: id, quantity: 11 }]],
    ["half a unit", (id: string) => [{ sizeId: id, quantity: 1.5 }]],
    ["a quantity as text", (id: string) => [{ sizeId: id, quantity: "1" }]],
    ["21 sizes", () => Array.from({ length: 21 }, () => ({ sizeId: randomUUID(), quantity: 1 }))],
  ])("%s is not a bag", async (_, items) => {
    const wrong = { items: items(shop.sizeId) };
    expect(await refusal(await shop.post("/orders", shop.form(wrong)))).toEqual([400, "invalid", { items: "invalid" }]);
    expect(await refusal(await shop.post("/shipping/quotes", { ...wrong, cep: "01310100" }))).toEqual([
      400,
      "invalid",
      { items: "invalid" },
    ]);
  });
});

describe("pickup", () => {
  const pickup = () => ({
    delivery: "pickup",
    shippingId: "",
    cep: "",
    street: "",
    number: "",
    district: "",
    city: "",
    state: "",
    expected: { itemsCents: 6500, shippingCents: 0 },
  });
  const pickupDays = async () =>
    ((await (await shop.api.request("/api/catalog")).json()) as Catalog).store.pickupDays;

  test("is free, asks for no address and no carrier, and is ready with the preparation", async () => {
    expect(await pickupDays()).toBe(3);
    const access = await shop.order(pickup());
    expect(shop.carriers.asked).toEqual([]);
    const order = await shop.show(access);
    expect(order).toMatchObject({
      pickup: true,
      totalCents: 6500,
      shippingCents: 0,
      shipping: { name: "Retirada em Florianópolis", days: 3 },
      address: [],
    });
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    const { rows } = await shop.database.query<{ key: string; text: string }>("SELECT key, text FROM outbox_emails");
    expect(rows).toHaveLength(3);
    for (const { key, text } of rows) {
      expect(text).toContain("Retirada em Florianópolis: grátis");
      expect(text).not.toContain("CEP");
      if (!key.startsWith("order-received")) expect(text).toMatch(/lugar e o horário .*pelo WhatsApp/);
    }
  });

  test("still asks who comes, and refuses another delivery", async () => {
    expect(await refusal(await shop.post("/orders", shop.form({ ...pickup(), name: "" })))).toEqual([
      400,
      "invalid",
      { name: "required" },
    ]);
    expect(await refusal(await shop.post("/orders", shop.form({ delivery: "drone" })))).toEqual([
      400,
      "invalid",
      { delivery: "invalid" },
    ]);
  });

  test("is not offered or sold once the team turns it off", async () => {
    await shop.database.query("UPDATE store_settings SET pickup = false");
    expect(await pickupDays()).toBeNull();
    expect(await refusal(await shop.post("/orders", shop.form(pickup())))).toEqual([409, "no_pickup"]);
    expect(await shop.count("orders")).toBe(0);
  });
});

describe("payment", () => {
  test("a test order that is paid leaves the stock as the team typed it", async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    expect((await shop.show(access)).status).toBe("paid");
    expect(await stock()).toBe(2);
    expect(await shop.count("stock_movements")).toBe(0);
    expect((await calma()).sale).toBe("open");
  });

  test("an order that is not a test takes its unit once, with the reason in the history", async () => {
    shop = await createTestStore({ test: false });
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    await Promise.all([notice(shop.gateway.last.id), notice(shop.gateway.last.id), shop.show(access)]);
    expect(await stock()).toBe(1);
    const { rows } = await shop.database.query("SELECT from_quantity, to_quantity, reason FROM stock_movements");
    expect(rows).toEqual([{ from_quantity: 2, to_quantity: 1, reason: "sale" }]);
  });

  test.each([
    ["another amount", { cents: 8389 }],
    ["another order", { reference: "outro" }],
  ])("a payment of %s does not pay the order", async (_, wrong) => {
    const access = await shop.order();
    Object.assign(shop.gateway.last.payment, { state: "paid", ...wrong });
    expect(await shop.show(access)).toMatchObject({ status: "awaiting_payment", pix: null });
  });

  test("a notice counts only when signed, and only the gateway's answer pays", async () => {
    const access = await shop.order();
    const { id, payment } = shop.gateway.last;
    expect(await refusal(await notice(id, { secret: "outro" }))).toEqual([401, "not_signed"]);
    expect((await shop.post(`/webhooks/mercado-pago?data.id=${id}`, {})).status).toBe(401);
    expect(await shop.count("webhook_events")).toBe(0);
    expect((await notice(id)).status).toBe(200);
    expect((await shop.show(access)).status).toBe("awaiting_payment");
    payment.state = "paid";
    await notice(id, { requestId: "r-2" });
    const { rows } = await shop.database.query("SELECT status FROM orders");
    expect(rows).toEqual([{ status: "paid" }]);
  });

  test("a notice the gateway could not confirm is used later", async () => {
    await shop.order();
    const { id, payment } = shop.gateway.last;
    payment.state = "paid";
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    expect((await notice(id)).status).toBe(200);
    shop.gateway.error = null;
    await tendOrders(shop.store);
    const { rows } = await shop.database.query(
      "SELECT status, (SELECT count(*)::int FROM webhook_events WHERE processed_at IS NULL) AS waiting FROM orders",
    );
    expect(rows).toEqual([{ status: "paid", waiting: 0 }]);
  });

  test("without any notice, the job finds the payment", async () => {
    await shop.order();
    shop.gateway.last.payment.state = "paid";
    await shop.database.query("UPDATE payments SET checked_at = now() - interval '2 minutes'");
    await tendOrders(shop.store);
    expect((await shop.database.query("SELECT status FROM orders")).rows).toEqual([{ status: "paid" }]);
  });

  test.each([
    ["silence", new ServiceError("Mercado Pago", 0), true],
    ["a locked key", new ServiceError("Mercado Pago", 423, "resource_locked"), true],
    ["an internal error", new ServiceError("Mercado Pago", 500, "internal_error"), true],
    ["a refused request", new ServiceError("Mercado Pago", 400, "property_value"), false],
    ["a used key", new ServiceError("Mercado Pago", 409, "idempotency_key_already_used"), false],
    ["a broken key", new ServiceError("Mercado Pago", 500, "idempotency_validation_failed"), false],
  ])("after %s the Pix can be asked for again", async (_, error, sameKey) => {
    shop.gateway.error = error;
    const access = await shop.order();
    expect((await shop.show(access)).pix).toBeNull();
    const again = () => shop.post(`/orders/${access.number}/payment`, {}, { "x-order-key": access.key });
    expect(await refusal(await again())).toEqual([503, "unavailable"]);
    shop.gateway.error = null;
    await shop.database.query("UPDATE orders SET expires_at = now() + interval '10 minutes'");
    expect(((await (await again()).json()) as { pix: unknown }).pix).not.toBeNull();
    const [first, second] = shop.gateway.requests;
    expect(first?.key === second?.key).toBe(sameKey);
    const { rows } = await shop.database.query("SELECT expires_at > now() + interval '59 minutes' AS renewed FROM orders");
    expect(rows).toEqual([{ renewed: true }]);
    expect(await shop.count("payments")).toBe(1);
  });
});

describe("when the hour is over", () => {
  const status = async () => (await shop.database.query("SELECT status FROM orders")).rows[0]?.status;

  test("the Pix is canceled first, and then the order expires", async () => {
    const access = await shop.order();
    await tendOrders(shop.store);
    expect(await status()).toBe("awaiting_payment");
    await past();
    await tendOrders(shop.store);
    expect(shop.gateway.canceled).toEqual([shop.gateway.last.id]);
    expect(await shop.show(access)).toMatchObject({ status: "expired", pix: null });
    expect(await refusal(await shop.post("/orders/1001/payment", {}, { "x-order-key": access.key }))).toEqual([
      409,
      "not_awaiting",
    ]);
  });

  test("a payment made in the last second counts", async () => {
    await shop.order();
    await past();
    shop.gateway.cancel = async () => {
      shop.gateway.last.payment.state = "paid";
    };
    await tendOrders(shop.store);
    expect(await status()).toBe("paid");
  });

  test("an order whose Pix never came ends without asking anyone", async () => {
    shop.gateway.error = new ServiceError("Mercado Pago", 401);
    await shop.order();
    await past();
    await tendOrders(shop.store);
    expect(await status()).toBe("expired");
  });

  test("a gateway that does not answer holds the order, for a day at most", async () => {
    await shop.order();
    await past();
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await tendOrders(shop.store);
    expect(await status()).toBe("awaiting_payment");
    await past("25 hours");
    await tendOrders(shop.store);
    expect(await status()).toBe("expired");
  });

  test("a payment made while the gateway was silent is found after the order was given up", async () => {
    await shop.order();
    shop.gateway.last.payment.state = "paid";
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await past("25 hours");
    await tendOrders(shop.store);
    expect(await status()).toBe("expired");
    shop.gateway.error = null;
    await shop.database.query("UPDATE payments SET checked_at = now() - interval '2 hours'");
    await tendOrders(shop.store);
    expect(await status()).toBe("paid");
  });

  test("an account that cannot be read for a moment ends no payment and loses no notice", async () => {
    await shop.order();
    const { id, payment } = shop.gateway.last;
    payment.state = "paid";
    const { gateway } = shop.store;
    shop.store.gateway = () => Promise.reject(new ServiceError("Mercado Pago", 503));
    await notice(id);
    await tendOrders(shop.store);
    expect(await status()).toBe("awaiting_payment");
    const { rows } = await shop.database.query("SELECT status, processed_at FROM payments, webhook_events");
    expect(rows).toEqual([{ status: "open", processed_at: null }]);
    const made = await shop.post("/orders", shop.form());
    expect(made.status).toBe(201);
    shop.store.gateway = gateway;
    await tendOrders(shop.store);
    const { rows: orders } = await shop.database.query("SELECT status FROM orders ORDER BY number");
    expect(orders).toEqual([{ status: "paid" }, { status: "awaiting_payment" }]);
  });

  test("a payment is over when the gateway does not know it", async () => {
    await shop.order();
    await past();
    shop.gateway.error = new ServiceError("Mercado Pago", 404);
    await tendOrders(shop.store);
    expect(await status()).toBe("expired");
  });

  test("a payment whose credential is gone neither ends nor is replaced, for a day at most", async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    shop.gateway.name = "simulation";
    await past();
    await tendOrders(shop.store);
    expect(await status()).toBe("awaiting_payment");
    expect((await shop.pay(access)).status).toBe(503);
    shop.gateway.name = "mercado-pago";
    await tendOrders(shop.store);
    expect(await status()).toBe("paid");

    shop = await createTestStore();
    await shop.order();
    shop.gateway.name = "simulation";
    await past("25 hours");
    await tendOrders(shop.store);
    expect(await status()).toBe("expired");
  });

  test("the simulation answers for its own payments after the credential arrives", async () => {
    const { gateway } = shop.store;
    shop.store.gateway = async () => shop.store.simulation;
    await shop.order();
    shop.store.gateway = gateway;
    await past();
    await shop.database.query("UPDATE payments SET gateway_id = replace(gateway_id, split_part(gateway_id, '.', 1), '1')");
    await tendOrders(shop.store);
    expect(await status()).toBe("paid");
  });

  test("a payment that arrives later still pays, and says when no unit was left", async () => {
    shop = await createTestStore({ stock: 1, test: false });
    await shop.order();
    const { id, payment } = shop.gateway.last;
    await past();
    await tendOrders(shop.store);
    await shop.order();
    payment.state = "paid";
    await notice(id);
    const { rows } = await shop.database.query("SELECT status, stock_short FROM orders ORDER BY number");
    expect(rows).toEqual([
      { status: "paid", stock_short: true },
      { status: "awaiting_payment", stock_short: false },
    ]);
  });
});

test("an order opens only with its key, and nothing personal is logged", async () => {
  shop = await createTestStore({ stock: 3 });
  const log = vi.mocked(console.error);
  const mine = await shop.order();
  const other = await shop.order({ requestKey: "11111111-1111-4111-8111-111111111111" });
  const open = (number: number | string, key: string) =>
    shop.api.request(`/api/orders/${number}`, { headers: { "x-order-key": key } });
  for (const [number, key] of [[mine.number, other.key], [mine.number, ""], [9999, mine.key], ["1 OR 1", mine.key]] as const) {
    expect(await refusal(await open(number, key))).toEqual([404, "not_found"]);
  }
  expect((await open(mine.number, mine.key)).headers.get("cache-control")).toBe("no-store");
  shop.gateway.error = new ServiceError("Mercado Pago", 500, "internal_error");
  await shop.order();
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ana|example|529|Paulista/i);
  expect(JSON.stringify(log.mock.calls)).not.toContain(mine.key);
});

test("one address cannot ask without end", async () => {
  const quote = (address: string) =>
    shop.post("/shipping/quotes", { items: [{ sizeId: shop.sizeId, quantity: 1 }], cep: "01310100" }, { "x-forwarded-for": address });
  for (let i = 0; i < 30; i++) expect((await quote("1.1.1.1")).status).toBe(200);
  expect(await refusal(await quote("1.1.1.1"))).toEqual([429, "too_many"]);
  // What the visitor writes before the proxy's part does not give a new count.
  expect((await quote("9.9.9.9, 1.1.1.1")).status).toBe(429);
  expect((await quote("2.2.2.2")).status).toBe(200);
});

test("a form with a mistake does not use up the orders of an address", async () => {
  shop = await createTestStore({ stock: 50 });
  for (let i = 0; i < 12; i++) expect((await shop.post("/orders", shop.form({ cpf: "1" }))).status).toBe(400);
  for (let i = 0; i < 10; i++) expect((await shop.post("/orders", shop.form())).status).toBe(201);
  expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([429, "too_many"]);
});

describe("emails", () => {
  const outcomes = async () =>
    (await shop.database.query("SELECT split_part(key, ':', 1) AS key, outcome FROM outbox_emails ORDER BY created_at, key")).rows;
  const pay = async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    return access;
  };

  test("in the test store, only the team gets them", async () => {
    await pay();
    await sendEmails(shop.store);
    expect(shop.sent.map(({ to, subject }) => [to, subject])).toEqual([
      ["loja@romantize.test", "[Teste] Novo pedido pago: 1001"],
    ]);
    expect(await outcomes()).toEqual([
      { key: "order-received", outcome: "held_back" },
      { key: "order-paid", outcome: "held_back" },
      { key: "order-paid-team", outcome: "sent" },
    ]);
  });

  test("the customer gets the code and the link, and then the confirmation, each once", async () => {
    shop = await createTestStore({ test: false });
    const { key } = await pay();
    await Promise.all([sendEmails(shop.store), sendEmails(shop.store)]);
    await sendEmails(shop.store);
    expect(shop.sent.map(({ to, subject }) => `${to} ${subject}`).sort()).toEqual([
      "ana@example.com Pagamento confirmado, pedido 1001",
      "ana@example.com Recebemos seu pedido 1001",
      "loja@romantize.test Novo pedido pago: 1001",
    ]);
    const received = shop.sent.find(({ subject }) => subject.startsWith("Recebemos"));
    for (const body of [received?.html, received?.text]) {
      expect(body).toContain(`https://loja.test/pedidos/1001#${key}`);
      expect(body).toContain(`code-${shop.gateway.requests[0]?.key}`);
      expect(body).toContain("Total: R$ 83,90");
    }
  });

  test("a failure tries again later with the same key and content, until 23 hours", async () => {
    await shop.database.query("UPDATE store_settings SET email = 'ana@example.com'");
    const tries: unknown[] = [];
    shop.store.sendEmail = async (message) => {
      tries.push(message);
      throw new ServiceError("Resend", 500);
    };
    await shop.order();
    await sendEmails(shop.store);
    await sendEmails(shop.store);
    expect(tries).toHaveLength(1);
    await shop.database.query("UPDATE outbox_emails SET next_at = now()");
    await sendEmails(shop.store);
    expect(tries[1]).toEqual(tries[0]);
    await shop.database.query("UPDATE outbox_emails SET next_at = now(), first_attempt_at = now() - interval '24 hours'");
    await sendEmails(shop.store);
    expect(tries).toHaveLength(2);
    expect(await outcomes()).toEqual([{ key: "order-received", outcome: "given_up" }]);
  });

  test("what the customer typed is text, and never HTML", async () => {
    await shop.order({ name: "<b>Ana</b>", street: 'Rua <img src="x">' });
    shop.gateway.last.payment.state = "paid";
    await shop.database.query("UPDATE payments SET checked_at = now() - interval '2 minutes'");
    await tendOrders(shop.store);
    await sendEmails(shop.store);
    expect(shop.sent[0]?.html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
    expect(shop.sent[0]?.html).toContain("Rua &lt;img src=&quot;x&quot;&gt;");
    expect(shop.sent[0]?.html).not.toMatch(/<b>|<img/);
  });

  test("without a provider, each email is recorded as simulated", async () => {
    await pay();
    await sendEmails({ database: shop.database, sendEmail: null });
    expect((await outcomes()).at(-1)).toEqual({ key: "order-paid-team", outcome: "simulated" });
  });
});

