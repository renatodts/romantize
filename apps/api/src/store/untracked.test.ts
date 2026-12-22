import type { Catalog } from "@romantize/core";
import { beforeEach, describe, expect, test } from "vitest";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

// "Calma" sells without a stock count, and the other candles keep theirs.
let shop: Awaited<ReturnType<typeof createTestStore>>;
const start = async (options: Parameters<typeof createTestStore>[0]) => {
  shop = await createTestStore(options);
  await track(false);
};
beforeEach(() => start({ stock: 0 }));

const track = (on: boolean) => shop.database.query("UPDATE products SET tracks_stock = $1 WHERE slug = 'calma'", [on]);
const rowsOf = async (text: string) => (await shop.database.query<Record<string, unknown>>(text)).rows;
const count = (stock: number, id = shop.sizeId) =>
  shop.database.query("UPDATE product_sizes SET stock = $1 WHERE id = $2", [stock, id]);
const stockOf = async (id = shop.sizeId) => (await rowsOf(`SELECT stock FROM product_sizes WHERE id = '${id}'`))[0]?.stock;
const onSale = async (slug = "calma") => {
  const { products } = (await (await shop.api.request("/api/catalog")).json()) as Catalog;
  return products.find((product) => product.slug === slug)?.sizes.map(({ sale, available }) => [sale, available]);
};
const units = (quantity: number, sizeId = shop.sizeId) => ({
  items: [{ sizeId, quantity }],
  expected: { itemsCents: 6500 * quantity, shippingCents: 1890 },
});

describe("what can be bought", () => {
  test("every size with nothing counted, while the other candles are sold out", async () => {
    expect(await onSale()).toEqual([
      ["open", 10],
      ["open", 10],
    ]);
    expect(await onSale("clara-manha")).toEqual([
      ["sold_out", 0],
      ["sold_out", 0],
    ]);
    await shop.database.query("UPDATE product_sizes SET weight_g = NULL WHERE id = $1", [shop.sizeId]);
    expect(await onSale()).toContainEqual(["off", 0]);
  });

  test("again and again, whatever other orders hold, up to the limit of one purchase", async () => {
    await shop.order(units(10));
    await shop.order(units(2));
    expect(await onSale()).toContainEqual(["open", 10]);
    expect(await onSale()).not.toContainEqual(["sold_out", 0]);
    await shop.order(units(10));
    expect(await refusal(await shop.post("/orders", shop.form(units(11))))).toEqual([400, "invalid", { items: "invalid" }]);
  });

  test("not together with a counted candle that ended", async () => {
    const items = [...units(1).items, { sizeId: await shop.size("clara-manha"), quantity: 1 }];
    expect(await refusal(await shop.post("/shipping/quotes", { items, cep: "01310100" }))).toEqual([409, "sold_out"]);
    const expected = { itemsCents: 13000, shippingCents: 1890 };
    expect(await refusal(await shop.post("/orders", shop.form({ items, expected })))).toEqual([409, "sold_out"]);
  });

  test("when the control is back on, only what was counted and nobody holds", async () => {
    await shop.order(units(2));
    await track(true);
    expect(await onSale()).toContainEqual(["sold_out", 0]);
    expect(await refusal(await shop.post("/orders", shop.form()))).toEqual([409, "sold_out"]);
    await count(5);
    expect(await onSale()).toContainEqual(["open", 3]);
  });
});

describe("the count", () => {
  test("does not change with a sale, and the counted candle of the same order goes down", async () => {
    await start({ stock: 3, test: false });
    const clara = await shop.size("clara-manha");
    const access = await shop.paidOrder({
      items: [...units(4).items, { sizeId: clara, quantity: 1 }],
      expected: { itemsCents: 32500, shippingCents: 1890 },
    });
    expect([await stockOf(), await stockOf(clara)]).toEqual([3, 2]);
    expect(await rowsOf("SELECT size_id, from_quantity, to_quantity FROM stock_movements")).toEqual([
      { size_id: clara, from_quantity: 3, to_quantity: 2 },
    ]);
    expect(await shop.teamOrder(access.number)).toMatchObject({ stockShort: false });
    const [email] = await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'order-paid-team:%'");
    expect(email?.text).not.toContain("não havia mais");
    await shop.teamOrder(access.number, "cancel", { stage: "paid" });
    expect([await stockOf(), await stockOf(clara)]).toEqual([3, 3]);
  });

  test("a payment that arrives late is kept, not returned", async () => {
    await start({ stock: 0, test: false });
    const access = await shop.order();
    await shop.expire();
    await tendOrders(shop.store);
    shop.gateway.last.payment.state = "paid";
    await shop.notice(shop.gateway.last.id);
    expect(await shop.show(access)).toMatchObject({ status: "paid", refund: null });
    expect(await shop.count("refunds")).toBe(0);
  });

  test("gets back only what was taken, whatever the setting is when the order is canceled", async () => {
    await start({ stock: 3, test: false });
    const untracked = await shop.paidOrder();
    await track(true);
    await shop.teamOrder(untracked.number, "cancel", { stage: "paid" });
    expect(await stockOf()).toBe(3);

    const tracked = await shop.paidOrder();
    expect(await stockOf()).toBe(2);
    await track(false);
    await shop.teamOrder(tracked.number, "cancel", { stage: "paid" });
    expect(await stockOf()).toBe(3);
  });
});
