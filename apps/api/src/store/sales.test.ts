import type { AgreedSale, OrderAccess } from "@romantize/core";
import { describe, expect, it } from "vitest";
import { createTestStore, crmReadKey, crmSecret, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;

const open = async (shop: Shop, link: string) => (await (await shop.saleCall(link)).json()) as AgreedSale;

/** What the page of the sale sends when the customer confirms. */
const confirm = (shop: Shop, link: string, changes: Record<string, unknown> = {}) => {
  const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 }, ...changes });
  return shop.saleCall(link, "/order", form);
};
const confirmed = async (...args: Parameters<typeof confirm>) => {
  const response = await confirm(...args);
  if (response.status !== 201) throw new Error(await response.text());
  return (await response.json()) as OrderAccess;
};

describe("the door of superbaileys", () => {
  it("takes nothing without a signature, with another one, or that is old", async () => {
    const shop = await createTestStore();
    const other = `whsec_${Buffer.from("the key of somebody else, not ours").toString("base64")}`;
    const late = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    expect((await shop.api.request("/api/integration/events", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await shop.event("sale.won", shop.won(), { secret: other })).status).toBe(401);
    expect((await shop.event("sale.won", shop.won(), { at: late(5.1) })).status).toBe(401);
    expect((await shop.event("sale.won", shop.won(), { at: late(-5.1) })).status).toBe(401);
    expect(await shop.count("won_sales")).toBe(0);
    expect(await shop.count("integration_messages")).toBe(0);
    expect((await shop.event("sale.won", shop.won(), { at: late(4.9) })).status).toBe(200);
  });

  it("refuses a body that was changed after it was signed", async () => {
    const shop = await createTestStore();
    const { Webhook } = await import("standardwebhooks");
    const at = new Date();
    const send = (body: string) =>
      shop.api.request("/api/integration/events", {
        method: "POST",
        headers: {
          "webhook-id": "m1",
          "webhook-timestamp": String(Math.floor(at.getTime() / 1000)),
          "webhook-signature": `v1,AAAA ${new Webhook(crmSecret).sign("m1", at, JSON.stringify({ type: "sale.won", data: shop.won() }))}`,
        },
        body,
      });
    expect((await send(JSON.stringify({ type: "sale.won", data: shop.won({ discountCents: 3000 }) }))).status).toBe(401);
    // One right signature among several is enough, as while a secret changes.
    expect((await send(JSON.stringify({ type: "sale.won", data: shop.won() }))).status).toBe(200);
  });

  it("is shut without a secret", async () => {
    const { createApi } = await import("../app.ts");
    const { store, database } = await createTestStore();
    const api = createApi(database, { store });
    expect((await api.request("/api/integration/events", { method: "POST", body: "{}" })).status).toBe(503);
    expect((await api.request("/api/integration/sales/x")).status).toBe(503);
  });

  it("names the field that is wrong, and keeps nothing of the message", async () => {
    const shop = await createTestStore();
    const item = { variantId: shop.sizeId, quantity: 1 };
    const unknown = "00000000-0000-4000-8000-000000000000";
    const wrong: [Record<string, unknown>, string][] = [
      [{ id: "" }, "data.id"],
      [{ version: 0 }, "data.version"],
      [{ version: "3" }, "data.version"],
      [{ contact: { name: "Ana" } }, "data.contact.id"],
      [{ items: [] }, "data.items"],
      [{ items: [{ ...item, quantity: 11 }] }, "data.items.0.quantity"],
      [{ items: [{ ...item, quantity: 0 }] }, "data.items.0.quantity"],
      [{ items: [item, item] }, "data.items.1.variantId"],
      [{ items: [{ variantId: unknown, quantity: 1 }] }, "data.items.0.variantId"],
      [{ discountCents: 3251 }, "data.discountCents"],
      [{ discountCents: 10.5 }, "data.discountCents"],
      [{ shippingCents: -1 }, "data.shippingCents"],
      [{ received: true }, "data.receivedCents"],
      [{ received: true, receivedCents: 6499 }, "data.receivedCents"],
      [{ received: "sim" }, "data.received"],
    ];
    for (const [changes, field] of wrong) {
      const response = await shop.event("sale.won", shop.won(changes));
      expect([response.status, await response.json()]).toEqual([400, { error: "invalid", field }]);
    }
    expect((await shop.event("deal.moved", shop.won())).status).toBe(400);
    expect(await shop.count("won_sales")).toBe(0);
    const { rows } = await shop.database.query("SELECT result, problem, subject FROM integration_messages ORDER BY id LIMIT 1 OFFSET 9");
    expect(rows).toEqual([{ result: "refused", problem: "data.discountCents", subject: "deal_88" }]);
  });

  it("answers a sale to whoever has the key to read", async () => {
    const shop = await createTestStore();
    await shop.event("sale.won", shop.won({ id: "venda/88 é" }));
    const read = (id: string, key: string) =>
      shop.api.request(`/api/integration/sales/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${key}` } });
    expect((await read("venda/88 é", "another")).status).toBe(401);
    expect((await read("another", crmReadKey)).status).toBe(404);
    expect(await (await read("venda/88 é", crmReadKey)).json()).toMatchObject({ id: "venda/88 é", state: "waiting", version: 3 });
  });
});

describe("a sale that was won", () => {
  it("gets a link that shows what was agreed", async () => {
    const shop = await createTestStore();
    const { applied, sale } = await shop.taken(shop.event("sale.won", shop.won({ discountCents: 3250 })));
    expect(applied).toBe(true);
    expect(sale).toEqual({
      id: "deal_88",
      version: 3,
      state: "waiting",
      pending: false,
      link: expect.stringMatching(/^https:\/\/loja\.test\/venda\/[0-9a-f-]{36}#[\w-]{43}$/),
      order: null,
      received: false,
      itemsCents: 6500,
      discountCents: 3250,
      problem: null,
    });
    expect(await open(shop, sale.link)).toMatchObject({
      state: "waiting",
      items: [{ name: "Calma", size: "170 g", priceCents: 6500, quantity: 1 }],
      discountCents: 3250,
      shippingCents: null,
      pickup: true,
      name: "Ana Souza",
      whatsapp: "5548936182576",
      email: "",
      order: null,
    });
    expect((await shop.saleCall(`${sale.link}x`)).status).toBe(404);
    expect((await shop.saleCall("/venda/1#x")).status).toBe(404);
  });

  it("follows the highest version, in whatever order they come", async () => {
    const shop = await createTestStore();
    const names = async () => (await shop.database.query<{ name: string }>("SELECT name FROM won_sales")).rows;
    const send = (version: number, name: string) =>
      shop.taken(shop.event("sale.won", shop.won({ version, contact: { id: "ct_1", name } })));
    expect((await send(5, "Cinco")).applied).toBe(true);
    expect((await send(4, "Quatro")).applied).toBe(false);
    expect((await send(5, "Outra")).applied).toBe(false);
    expect(await names()).toEqual([{ name: "Cinco" }]);
    expect((await send(7, "Sete")).applied).toBe(true);
    expect(await names()).toEqual([{ name: "Sete" }]);
  });

  it("is one, with one link, however many times it comes", async () => {
    const shop = await createTestStore();
    const all = await Promise.all([1, 2, 3].map(() => shop.taken(shop.event("sale.won", shop.won(), { id: "same" }))));
    expect(all.filter(({ applied }) => applied)).toHaveLength(1);
    expect(new Set(all.map(({ sale }) => sale.link)).size).toBe(1);
    expect(await shop.count("won_sales")).toBe(1);
  });

  it("becomes an order with the discount, whose Pix is of the total", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ discountCents: 1000 })));
    const expected = { itemsCents: 6500, discountCents: 1000, shippingCents: 1890 };
    const access = await confirmed(shop, sale.link, { expected });
    expect(shop.gateway.last.payment.cents).toBe(7390);
    const order = await shop.show(access);
    expect(order).toMatchObject({ status: "awaiting_payment", itemsCents: 6500, discountCents: 1000, totalCents: 7390 });
    const { rows } = await shop.database.query<{ text: string }>("SELECT text FROM outbox_emails");
    expect(rows[0]?.text).toContain("Desconto combinado: menos R$ 10\n");
    // Another confirmation, even with other data, finds the same order.
    expect(await confirmed(shop, sale.link, { expected, name: "Outra Pessoa" })).toEqual(access);
    expect(await open(shop, sale.link)).toMatchObject({ state: "paying", order: access });

    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    expect(await open(shop, sale.link)).toMatchObject({ state: "ordered", order: access });
    expect(await confirmed(shop, sale.link, { expected })).toEqual(access);
    expect(await shop.count("orders")).toBe(1);
  });

  it("makes one order when it is confirmed twice at once", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const [one, two] = await Promise.all([confirmed(shop, sale.link), confirmed(shop, sale.link)]);
    expect(one).toEqual(two);
    expect(await shop.count("orders")).toBe(1);
  });

  it("refuses other terms than the ones the page showed", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ discountCents: 1000 })));
    expect(await refusal(await confirm(shop, sale.link))).toEqual([409, "price_changed"]);
  });

  it("offers only the cheapest carrier at the agreed shipping, and the pickup for free", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ shippingCents: 900 })));
    const quote = await (await shop.saleCall(sale.link, "/quotes", { cep: "01310-100" })).json();
    expect(quote).toEqual({ itemsCents: 6500, options: [{ id: "1", name: "Correios PAC", priceCents: 900, days: 8 }] });
    const refused = await confirm(shop, sale.link, { shippingId: "2" });
    expect(await refusal(refused)).toEqual([409, "price_changed"]);
    const expected = { itemsCents: 6500, discountCents: 0, shippingCents: 0 };
    const access = await confirmed(shop, sale.link, { delivery: "pickup", expected });
    expect((await shop.show(access)).totalCents).toBe(6500);
  });

  it("can be bought again after its order expired, and gives back a Pix that came too late", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const first = await confirmed(shop, sale.link);
    const pix = shop.gateway.last;
    await shop.expire();
    await tendOrders(shop.store);
    expect(await open(shop, sale.link)).toMatchObject({ state: "waiting", order: null });
    const second = await confirmed(shop, sale.link);
    expect(second.number).not.toBe(first.number);

    pix.payment.state = "paid";
    await shop.notice(pix.id);
    expect(await shop.show(first)).toMatchObject({ status: "canceled", refund: { cents: 8390 } });
    expect((await shop.show(second)).status).toBe("awaiting_payment");
    expect(await open(shop, sale.link)).toMatchObject({ state: "paying", order: second });
  });

  it("goes on with the Pix that came late when nothing else happened", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link);
    await shop.expire();
    await tendOrders(shop.store);
    shop.gateway.last.payment.state = "paid";
    await shop.notice(shop.gateway.last.id);
    expect((await shop.show(access)).status).toBe("paid");
    expect(await open(shop, sale.link)).toMatchObject({ state: "ordered", order: access });
  });

  it("asks for a person when the Pix came late and the sale already had other terms", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link);
    await shop.expire();
    await tendOrders(shop.store);
    const two = { items: [{ variantId: shop.sizeId, quantity: 2 }] };
    await shop.taken(shop.event("sale.won", shop.won({ version: 4, ...two })));
    shop.gateway.last.payment.state = "paid";
    await shop.notice(shop.gateway.last.id);
    expect((await shop.show(access)).status).toBe("paid");
    const says = async (version: number, changes = {}) =>
      (await shop.taken(shop.event("sale.won", shop.won({ version, ...changes })))).sale;
    expect(await says(5, two)).toMatchObject({ state: "ordered", itemsCents: 6500, problem: "changed_after_order" });
    const { rows } = await shop.database.query("SELECT 1 FROM outbox_emails WHERE key LIKE 'sale-changed_after_order%'");
    expect(rows).toHaveLength(1);
    expect(await says(6)).toMatchObject({ state: "ordered", problem: null });
  });

  it("is kept when a candle ended or left the site, and says why it cannot be bought", async () => {
    const shop = await createTestStore({ stock: 1 });
    const two = shop.won({ items: [{ variantId: shop.sizeId, quantity: 2 }] });
    const { sale } = await shop.taken(shop.event("sale.won", two));
    expect(sale).toMatchObject({ state: "waiting", problem: "sold_out" });
    expect(await refusal(await confirm(shop, sale.link, { expected: { itemsCents: 13000, discountCents: 0, shippingCents: 1890 } }))).toEqual([
      409,
      "sold_out",
    ]);
    await shop.database.query("UPDATE products SET published = false WHERE slug = 'calma'");
    expect((await open(shop, sale.link)).problem).toBe("not_for_sale");
    expect(await refusal(await confirm(shop, sale.link))).toEqual([409, "not_for_sale"]);
  });

  it("holds its prices for 30 days, and a new version brings the ones of then", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    await shop.database.query("UPDATE product_sizes SET price_cents = 3500 WHERE id = $1", [shop.sizeId]);
    expect((await open(shop, sale.link)).itemsCents).toBe(6500);
    await shop.database.query("UPDATE won_sales SET agreed_at = now() - interval '29 days 23 hours'");
    expect((await open(shop, sale.link)).problem).toBeNull();
    await shop.database.query("UPDATE won_sales SET agreed_at = now() - interval '30 days 1 minute'");
    expect((await open(shop, sale.link)).problem).toBe("link_expired");
    expect(await refusal(await confirm(shop, sale.link))).toEqual([409, "sale_over"]);
    const again = await shop.taken(shop.event("sale.won", shop.won({ version: 4 })));
    expect(again.sale).toMatchObject({ link: sale.link, itemsCents: 3500, problem: null });
  });

  it("keeps a version that comes during a payment, and applies it when that payment does not end well", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    await confirmed(shop, sale.link);
    const newer = shop.won({ version: 4, discountCents: 500 });
    const during = await shop.taken(shop.event("sale.won", newer));
    expect(during).toMatchObject({ applied: false, sale: { state: "paying", pending: true, discountCents: 0, version: 3 } });
    // The same one again is not news, and neither is an older one.
    await shop.event("sale.won", shop.won({ version: 4, discountCents: 900 }));
    await shop.expire();
    await tendOrders(shop.store);
    expect(await open(shop, sale.link)).toMatchObject({ state: "waiting", discountCents: 500 });
  });

  it("stays as it was paid when it changes later, and only a change of the terms asks for a person", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link);
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    const renamed = shop.won({ version: 4, contact: { id: "ct_1", name: "Ana S." } });
    expect((await shop.taken(shop.event("sale.won", renamed))).sale).toMatchObject({ state: "ordered", order: access.number, problem: null });
    const changed = await shop.taken(shop.event("sale.won", shop.won({ version: 5, discountCents: 500 })));
    expect(changed).toMatchObject({ applied: false, sale: { version: 5, problem: "changed_after_order", discountCents: 0 } });
  });
});
