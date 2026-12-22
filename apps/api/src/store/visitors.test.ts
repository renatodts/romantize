import type { OrderAccess } from "@romantize/core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;

const buy = (shop: Shop, quantity: number, address = "200.1.1.1", sizeId = shop.sizeId, price = 6500) =>
  shop.post(
    "/orders",
    shop.form({ items: [{ sizeId, quantity }], expected: { itemsCents: price * quantity, shippingCents: 1890 } }),
    // What a visitor writes comes before what the proxy saw.
    address ? { "x-forwarded-for": `9.9.9.${quantity}, ${address}` } : {},
  );
const status = async (...args: Parameters<typeof buy>) => (await buy(...args)).status;
const refused = [409, "too_many_waiting"];
const held = async ({ database }: Shop) =>
  (await database.query<{ units: number }>(
    `SELECT COALESCE(sum(quantity), 0)::integer AS units FROM order_items JOIN orders ON orders.id = order_id
     WHERE status = 'awaiting_payment'`,
  )).rows[0]?.units;

afterEach(() => void vi.useRealTimers());

describe("one visitor", () => {
  test("holds, in all orders that wait, as many units of a size as one purchase has", async () => {
    const shop = await createTestStore({ stock: 100 });
    expect(await status(shop, 6)).toBe(201);
    expect(await refusal(await buy(shop, 5))).toEqual(refused);
    expect(await held(shop)).toBe(6);
    expect(await status(shop, 4)).toBe(201);
    expect(await refusal(await buy(shop, 1))).toEqual(refused);
    expect(await status(shop, 5, "200.1.1.1", await shop.size("calma", "100 g"), 5000)).toBe(201);
    expect(await status(shop, 10, "200.2.2.2")).toBe(201);
  });

  test("is counted right in two purchases at once", async () => {
    const shop = await createTestStore({ stock: 100 });
    const answers = await Promise.all([status(shop, 6), status(shop, 6)]);
    expect(answers.sort()).toEqual([201, 409]);
    expect(await held(shop)).toBe(6);
  });

  test("buys again once the order is paid, canceled or expired", async () => {
    const shop = await createTestStore({ stock: 100 });
    const make = async () => (await (await buy(shop, 10)).json()) as OrderAccess;
    const paid = await make();
    shop.gateway.last.payment.state = "paid";
    await shop.show(paid);
    await shop.cancel(await make());
    await make();
    await shop.expire();
    await tendOrders(shop.store);
    expect(await status(shop, 10)).toBe(201);
    expect(await refusal(await buy(shop, 1))).toEqual(refused);
  });

  test("is forgotten after an hour", async () => {
    const shop = await createTestStore({ stock: 100 });
    vi.useFakeTimers({ toFake: ["Date"] });
    expect(await status(shop, 10)).toBe(201);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(await status(shop, 10)).toBe(201);
  });
});

describe("nobody is refused", () => {
  test("for a candle without stock control, or when the address is not known", async () => {
    const shop = await createTestStore({ stock: 100 });
    expect([await status(shop, 10, ""), await status(shop, 10, "")]).toEqual([201, 201]);
    await shop.database.query("UPDATE products SET tracks_stock = false WHERE slug = 'calma'");
    expect([await status(shop, 10), await status(shop, 10)]).toEqual([201, 201]);
  });

  test("in a sale that the team agreed on", async () => {
    const shop = await createTestStore({ stock: 100 });
    expect(await status(shop, 10)).toBe(201);
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
    const [, id, key = ""] = /venda\/([^#]+)#(.+)$/.exec(sale.link) ?? [];
    const headers = { "x-sale-key": key, "x-forwarded-for": "200.1.1.1" };
    expect((await shop.post(`/sales/${id}/order`, form, headers)).status).toBe(201);
  });
});
