import type { AgreedSale, OrderAccess } from "@romantize/core";
import { describe, expect, it } from "vitest";
import { returnMoney } from "./refunds.ts";
import { ServiceError } from "./outside.ts";
import { settleSales } from "./sales.ts";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;

const paidOutside = (shop: Shop, changes: Record<string, unknown> = {}) =>
  shop.won({ received: true, receivedCents: 6500, ...changes });
const open = async (shop: Shop, link: string) => (await (await shop.saleCall(link)).json()) as AgreedSale;
const confirm = (shop: Shop, link: string, changes: Record<string, unknown> = {}) => {
  const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 0 }, ...changes });
  return shop.saleCall(link, "/order", form);
};
const confirmed = async (...args: Parameters<typeof confirm>) => {
  const response = await confirm(...args);
  if (response.status !== 201) throw new Error(await response.text());
  return (await response.json()) as OrderAccess;
};
const withShipping = { expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } };
const keys = async (shop: Shop) =>
  (await shop.database.query<{ key: string }>("SELECT key FROM outbox_emails ORDER BY created_at, key")).rows.map(
    ({ key }) => key.split(":")[0] ?? "",
  ).sort();
/** The email that tells the team of a sale. */
const warning = async ({ database }: Shop) =>
  (await database.query<{ text: string }>("SELECT text FROM outbox_emails WHERE key LIKE 'sale-%-team:%'")).rows[0]?.text ?? "";
/** What the customer was told when the order that waited for payment ended. */
const told = async ({ database }: Shop) =>
  (await database.query<{ text: string }>("SELECT text FROM outbox_emails WHERE key LIKE 'order-canceled:%'")).rows.map(({ text }) => text);
const asked = ({ gateway }: Shop) => [gateway.requests.length, gateway.charges.length, gateway.refunded.length, gateway.canceled.length];

describe("a sale whose money came without the site", () => {
  it("is an order paid from the start, that asks no gateway", async () => {
    const shop = await createTestStore({ test: false });
    const { sale } = await shop.taken(shop.event("sale.won", paidOutside(shop)));
    expect(sale).toMatchObject({ received: true, state: "waiting", problem: null });
    const access = await confirmed(shop, sale.link, { payment: undefined });
    expect(await shop.show(access)).toMatchObject({ status: "paid", stage: "paid", payment: "outside", totalCents: 6500, shippingCents: 0 });
    expect(asked(shop)).toEqual([0, 0, 0, 0]);
    expect(await keys(shop)).toEqual(["order-paid", "order-paid-team"]);
    const { rows } = await shop.database.query("SELECT stock FROM product_sizes WHERE id = $1", [shop.sizeId]);
    expect(rows).toEqual([{ stock: 1 }]);
    expect(await open(shop, sale.link)).toMatchObject({ state: "ordered", order: access });
  });

  it("goes on without units, paused or past its days, and warns the team", async () => {
    const shop = await createTestStore({ stock: 0 });
    const { sale } = await shop.taken(shop.event("sale.won", paidOutside(shop)));
    await shop.database.query("UPDATE products SET published = false WHERE slug = 'calma'");
    await shop.database.query("UPDATE won_sales SET agreed_at = now() - interval '60 days'");
    shop.store.sells = false;
    expect((await open(shop, sale.link)).problem).toBeNull();
    const { number } = await confirmed(shop, sale.link);
    expect((await shop.teamOrder(number)).stockShort).toBe(true);
  });

  it("offers only the cheapest carrier, at the shipping that came with the money", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", paidOutside(shop, { shippingCents: 1500, receivedCents: 8000 })));
    expect(await (await shop.saleCall(sale.link, "/quotes", { cep: "01310-100" })).json()).toMatchObject({
      options: [{ id: "1", priceCents: 1500 }],
    });
    expect((await open(shop, sale.link)).pickup).toBe(false);
    expect(await refusal(await confirm(shop, sale.link, { delivery: "pickup" }))).toEqual([409, "no_pickup"]);
    const expected = { itemsCents: 6500, discountCents: 0, shippingCents: 1500 };
    expect((await shop.show(await confirmed(shop, sale.link, { expected }))).totalCents).toBe(8000);
  });

  it("is what the team says too, and no message takes that back", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const [before] = await shop.teamSales();
    expect(before).toMatchObject({ externalId: "deal_88", state: "waiting", received: false, name: "Ana Souza" });
    expect((await shop.teamSale(`${before?.id}/received`)).status).toBe(200);
    expect((await shop.teamSale(`${before?.id}/received`)).status).toBe(200);
    const { rows } = await shop.database.query("SELECT area, subject, changes FROM admin_log");
    expect(rows).toEqual([{ area: "sale", subject: "deal_88", changes: [{ field: "received", from: false, to: true }] }]);
    const again = await shop.taken(shop.event("sale.won", shop.won({ version: 4, received: false })));
    expect(again).toMatchObject({ applied: true, sale: { received: true } });
    expect(await shop.show(await confirmed(shop, sale.link))).toMatchObject({ status: "paid", payment: "outside" });
    expect(await refusal(await shop.teamSale(`${before?.id}/received`))).toEqual([409, "not_now"]);
    expect((await shop.teamSale("nothing/received")).status).toBe(404);
  });

  it("ends the Pix that was open before the team marks it", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link, withShipping);
    const [{ id = "" } = {}] = await shop.teamSales();
    expect((await shop.teamSale(`${id}/received`)).status).toBe(200);
    expect(shop.gateway.last.payment.state).toBe("closed");
    expect((await shop.show(access)).status).toBe("canceled");
    expect(await open(shop, sale.link)).toMatchObject({ state: "waiting", received: true });
    const [text, ...more] = await told(shop);
    expect(more).toEqual([]);
    expect(text).toContain("Recebemos o seu pagamento");
    expect(text).toContain(`Confirmar a compra: ${sale.link}`);
    expect(text).not.toContain("Nada foi cobrado neste pedido");
  });

  it("tells of the money too when a card was in review, and not when the sale was lost", async () => {
    const shop = await createTestStore();
    const texts: string[] = [];
    for (const [id, news] of [["deal_90", paidOutside(shop, { id: "deal_90", version: 4 })], ["deal_91", { id: "deal_91", version: 4 }]] as const) {
      const { sale } = await shop.taken(shop.event("sale.won", shop.won({ id })));
      const access = await confirmed(shop, sale.link, { ...withShipping, payment: "card" });
      shop.gateway.card = { state: "open", problem: "" };
      await shop.pay(access);
      await shop.taken(shop.event("items" in news ? "sale.won" : "sale.lost", news));
      shop.gateway.last.payment.state = "closed";
      await shop.show(access);
      await settleSales(shop.store);
      expect((await shop.show(access)).status).toBe("canceled");
      texts.push(...(await told(shop)).filter((text) => !texts.includes(text)));
    }
    expect(texts[0]).toContain("Recebemos o seu pagamento");
    expect(texts[1]).toContain("Nada foi cobrado neste pedido.");
    expect(texts[1]).not.toContain("Recebemos o seu pagamento");
  });

  it("tells of the money, and not of the time, when a review outlives the hour", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link, { ...withShipping, payment: "card" });
    shop.gateway.card = { state: "open", problem: "" };
    await shop.pay(access);
    await shop.taken(shop.event("sale.won", paidOutside(shop, { version: 4 })));
    await shop.expire();
    shop.gateway.last.payment.state = "closed";
    await shop.database.query("UPDATE payments SET checked_at = now() - interval '1 hour'");
    await tendOrders(shop.store);
    await settleSales(shop.store);
    expect((await shop.show(access)).status).toBe("canceled");
    expect(await told(shop)).toEqual([expect.stringContaining(`Confirmar a compra: ${sale.link}`)]);
    expect(await open(shop, sale.link)).toMatchObject({ state: "waiting", received: true });
  });

  it("does not tell of money when the team marks a sale that was just lost", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    await confirmed(shop, sale.link, withShipping);
    shop.gateway.error = new ServiceError("Mercado Pago", 0);
    await shop.taken(shop.event("sale.lost", { id: "deal_88", version: 4 }));
    shop.gateway.error = null;
    const [{ id = "" } = {}] = await shop.teamSales();
    expect(await refusal(await shop.teamSale(`${id}/received`))).toEqual([409, "not_now"]);
    expect(await told(shop)).toEqual([expect.stringContaining("Nada foi cobrado neste pedido.")]);
    expect(await open(shop, sale.link)).toMatchObject({ state: "canceled", received: false });
  });

  it("is not marked when the site was paid at that moment, or a card is in review", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link, withShipping);
    const [{ id = "" } = {}] = await shop.teamSales();
    shop.gateway.last.payment.state = "paid";
    expect(await refusal(await shop.teamSale(`${id}/received`))).toEqual([409, "not_now"]);
    expect(await shop.show(access)).toMatchObject({ status: "paid", payment: "pix" });

    const other = await shop.taken(shop.event("sale.won", shop.won({ id: "deal_89" })));
    const second = await confirmed(shop, other.sale.link, { ...withShipping, payment: "card" });
    shop.gateway.card = { state: "open", problem: "" };
    await shop.pay(second);
    const waiting = (await shop.teamSales()).find(({ externalId }) => externalId === "deal_89");
    expect(await refusal(await shop.teamSale(`${waiting?.id}/received`))).toEqual([409, "not_now"]);
    // The same news from superbaileys waits for the card.
    const news = await shop.taken(shop.event("sale.won", paidOutside(shop, { id: "deal_89", version: 4 })));
    expect(news).toMatchObject({ applied: false, sale: { state: "paying", pending: true, received: false } });
    shop.gateway.last.payment.state = "closed";
    await shop.show(second);
    await shop.expire();
    await tendOrders(shop.store);
    expect(await open(shop, other.sale.link)).toMatchObject({ state: "waiting", received: true });
  });

  it("ends an open Pix by itself when superbaileys says that the money came", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link, withShipping);
    const news = await shop.taken(shop.event("sale.won", paidOutside(shop, { version: 4 })));
    expect(news).toMatchObject({ applied: true, sale: { version: 4, state: "waiting", pending: false, received: true } });
    expect((await shop.show(access)).status).toBe("canceled");
    expect((await told(shop))[0]).toContain(`Confirmar a compra: ${sale.link}`);
  });
});

describe("a sale that was lost", () => {
  it("is over, with its link, and comes back with a newer version", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const lost = await shop.taken(shop.event("sale.lost", { id: "deal_88", version: 4 }));
    expect(lost).toMatchObject({ applied: true, sale: { state: "canceled", problem: null } });
    expect(await refusal(await confirm(shop, sale.link, withShipping))).toEqual([409, "sale_over"]);
    expect(await shop.teamSales()).toEqual([]);
    expect(await shop.teamSales("lost")).toHaveLength(1);
    expect(await shop.count("outbox_emails")).toBe(0);
    const back = await shop.taken(shop.event("sale.won", shop.won({ version: 5 })));
    expect(back.sale).toMatchObject({ state: "waiting", link: sale.link });
  });

  it("stays lost when it was won before, in a message that came after", async () => {
    const shop = await createTestStore();
    const lost = await shop.taken(shop.event("sale.lost", { id: "deal_88", version: 6 }));
    expect(lost).toMatchObject({ applied: true, sale: { state: "canceled", version: 6 } });
    const old = await shop.taken(shop.event("sale.won", shop.won({ version: 5 })));
    expect(old).toMatchObject({ applied: false, sale: { state: "canceled", version: 6 } });
  });

  it("ends an open Pix, and leaves a paid order for a person", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
    const access = await confirmed(shop, sale.link, withShipping);
    const lost = await shop.taken(shop.event("sale.lost", { id: "deal_88", version: 4 }));
    expect(lost).toMatchObject({ applied: true, sale: { state: "canceled" } });
    expect((await shop.show(access)).status).toBe("canceled");

    const other = await shop.taken(shop.event("sale.won", shop.won({ id: "deal_89" })));
    const second = await confirmed(shop, other.sale.link, withShipping);
    shop.gateway.last.payment.state = "paid";
    for (const version of [4, 5]) {
      expect(await shop.taken(shop.event("sale.lost", { id: "deal_89", version }))).toMatchObject({
        applied: false,
        sale: { state: "ordered", order: second.number, problem: "changed_after_order", version },
      });
    }
    expect((await keys(shop)).filter((key) => key === "sale-changed_after_order-team")).toHaveLength(1);
    expect(await warning(shop)).toContain(`/admin/pedidos/${second.number}`);
  });

  it("asks a person to give back what was received, once, until they say so", async () => {
    const shop = await createTestStore();
    await shop.event("sale.won", paidOutside(shop));
    for (const version of [4, 5]) {
      const { sale } = await shop.taken(shop.event("sale.lost", { id: "deal_88", version }));
      expect(sale).toMatchObject({ state: "canceled", problem: "refund_due" });
    }
    expect(await keys(shop)).toEqual(["sale-refund_due-team"]);
    const [{ id = "" } = {}] = await shop.teamSales();
    expect(await warning(shop)).toContain(`/admin/pedidos/venda/${id}`);
    expect(await warning(shop)).not.toMatch(/superbaileys/i);
    expect(await refusal(await shop.teamSale(`${id}/received`))).toEqual([409, "not_now"]);
    expect((await shop.teamSale(`${id}/returned`)).status).toBe(200);
    expect(await shop.teamSales()).toEqual([]);
    expect((await shop.teamSales("lost"))[0]).toMatchObject({ problem: null, received: false });
    expect(await refusal(await shop.teamSale(`${id}/returned`))).toEqual([409, "not_now"]);
  });
});

describe("an order received outside that is canceled", () => {
  it("waits for a person to give the money back, whatever its age, and asks no gateway", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", paidOutside(shop)));
    const access = await confirmed(shop, sale.link);
    const { number } = access;
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '200 days'");
    expect(await shop.teamOrder(number, "cancel", { stage: "paid" })).toMatchObject({ refundByHand: true });
    await shop.database.query("UPDATE refunds SET next_at = now() - interval '1 day', created_at = now() - interval '3 days'");
    await returnMoney(shop.store);
    expect(asked(shop)).toEqual([0, 0, 0, 0]);
    expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "waiting", cents: 6500 } });
    expect((await shop.teamList("show=todo"))).toMatchObject([{ number, refundByHand: true }]);
    const texts = async (key: string) =>
      (await shop.database.query<{ text: string }>("SELECT text FROM outbox_emails WHERE key LIKE $1", [`${key}:%`])).rows[0]?.text;
    expect(await texts("order-canceled")).toContain("todo o valor, como combinarmos com você pelo WhatsApp.");
    expect(await texts("order-canceled")).not.toContain("mesmo meio");

    expect(await shop.teamOrder(number, "refunded", {})).toMatchObject({ refundByHand: false, order: { refund: { state: "done" } } });
    expect(await texts("payment-returned")).toContain("como combinamos");
    expect((await shop.teamList("show=todo"))).toEqual([]);
    expect(await refusal(await shop.team(number, "refunded", {}))).toEqual([409, "not_now"]);
  });

  it("goes back without what the customer pays, when the team says so", async () => {
    const shop = await createTestStore();
    const { sale } = await shop.taken(shop.event("sale.won", paidOutside(shop, { shippingCents: 1500, receivedCents: 8000 })));
    const access = await confirmed(shop, sale.link, { expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1500 } });
    const choice = { stage: "paid", shippingBy: "customer", returnBy: "store", refundCents: 6500 };
    const kept = { shippingCents: 1500, returnCents: 0, interestCents: 0 };
    expect(await shop.teamOrder(access.number, "cancel", choice)).toMatchObject({
      refundByHand: true,
      order: { refund: { state: "waiting", cents: 6500, kept } },
    });
    await shop.teamOrder(access.number, "refunded", {});
    expect(await shop.show(access)).toMatchObject({ refund: { state: "done", cents: 6500, kept } });
    const { rows } = await shop.database.query<{ text: string }>(
      "SELECT text FROM outbox_emails WHERE split_part(key, ':', 1) IN ('order-canceled', 'payment-returned') ORDER BY key",
    );
    expect(rows).toHaveLength(2);
    for (const { text } of rows) {
      expect(text).toContain("Descontamos do valor pago");
      expect(text).not.toContain("mesmo meio");
    }
    expect(asked(shop)).toEqual([0, 0, 0, 0]);
  });

  it("is only for money received outside", async () => {
    const shop = await createTestStore();
    const { number } = await shop.paidOrder();
    shop.gateway.keeps = true;
    await shop.teamOrder(number, "cancel", { stage: "paid" });
    expect(await refusal(await shop.team(number, "refunded", {}))).toEqual([409, "not_now"]);
  });
});
