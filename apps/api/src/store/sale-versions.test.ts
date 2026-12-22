import type { AgreedSale, OrderAccess } from "@romantize/core";
import { describe, expect, it } from "vitest";
import { settleSales } from "./sales.ts";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;
type Changes = Record<string, unknown>;

const bia = { id: "ct_2", name: "Bia Lima", whatsapp: null, email: "bia@example.com" };
const candles = ({ sizeId }: Shop, quantity: number) => [{ variantId: sizeId, quantity }];
const win = (shop: Shop, version: number, changes: Changes = {}) => shop.taken(shop.event("sale.won", shop.won({ version, ...changes })));
const lose = (shop: Shop, version: number) => shop.taken(shop.event("sale.lost", { id: "deal_88", version }));
/** The field that a version was refused for. */
const refusedFor = async (shop: Shop, version: number, changes: Changes) => {
  const response = await shop.event("sale.won", shop.won({ version, ...changes }));
  return [response.status, ((await response.json()) as { field?: string }).field];
};
const priceIs = ({ database, sizeId }: Shop, cents: number, id = sizeId) =>
  database.query("UPDATE product_sizes SET price_cents = $2 WHERE id = $1", [id, cents]);
const expireLink = ({ database }: Shop) => database.query("UPDATE won_sales SET agreed_at = now() - interval '31 days'");
const open = async (shop: Shop, link: string) => (await (await shop.saleCall(link)).json()) as AgreedSale;
const kept = async ({ database }: Shop) =>
  (await database.query("SELECT version::integer, contact_id, name, agreed_at FROM won_sales")).rows[0] as Changes;
const warnings = async ({ database }: Shop) =>
  (await database.query("SELECT 1 FROM outbox_emails WHERE key LIKE 'sale-changed_after_order-team:%'")).rows.length;

const confirm = (shop: Shop, link: string, changes: Changes = {}) => {
  const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 }, ...changes });
  return shop.saleCall(link, "/order", form);
};
const confirmed = async (...args: Parameters<typeof confirm>) => {
  const response = await confirm(...args);
  if (response.status !== 201) throw new Error(await response.text());
  return (await response.json()) as OrderAccess;
};
/** A sale of version 3 that was paid on the site. */
async function paid(changes: Changes = {}) {
  const shop = await createTestStore();
  const { sale } = await win(shop, 3, changes);
  const access = await confirmed(shop, sale.link);
  shop.gateway.last.payment.state = "paid";
  await shop.show(access);
  return { shop, access };
}

describe("a version that changes only the contact", () => {
  it("leaves the price, the link and its days, even after the price went up or the discount got too big", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3, { discountCents: 3250 });
    const before = await kept(shop);
    await priceIs(shop, 9000);
    const { applied, sale: after } = await win(shop, 4, { discountCents: 3250, contact: bia });
    expect(applied).toBe(true);
    expect(after).toEqual({ ...sale, version: 4 });
    expect(await kept(shop)).toEqual({ version: 4, contact_id: "ct_2", name: "Bia Lima", agreed_at: before.agreed_at });
    // Half of the candles is less than the discount now, and nobody checks it again.
    await priceIs(shop, 5000);
    expect((await win(shop, 5, { discountCents: 3250 })).sale).toEqual({ ...sale, version: 5 });
  });

  it("does not renew a link that expired", async () => {
    const shop = await createTestStore();
    await win(shop, 3);
    await expireLink(shop);
    await priceIs(shop, 9000);
    expect((await win(shop, 4, { contact: bia })).sale).toMatchObject({ version: 4, itemsCents: 6500, problem: "link_expired" });
  });

  it("changes nothing of a paid order, and asks for nobody", async () => {
    const { shop, access } = await paid({ discountCents: 0 });
    await priceIs(shop, 9000);
    const { sale } = await win(shop, 4, { contact: bia });
    expect(sale).toMatchObject({ version: 4, state: "ordered", order: access.number, itemsCents: 6500, problem: null });
    expect(await kept(shop)).toMatchObject({ contact_id: "ct_2", name: "Bia Lima" });
    expect(await shop.show(access)).toMatchObject({ status: "paid", name: "Ana Souza", totalCents: 8390 });
    expect(await warnings(shop)).toBe(0);
  });

  it("applies while an order waits for its payment, and leaves the Pix open", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    const access = await confirmed(shop, sale.link);
    expect(await win(shop, 4, { contact: bia })).toMatchObject({ applied: true, sale: { version: 4, state: "paying", pending: false } });
    expect(await kept(shop)).toMatchObject({ contact_id: "ct_2" });
    expect((await shop.show(access)).status).toBe("awaiting_payment");
    // The same while other terms wait too: they go on waiting, as they were.
    await win(shop, 5, { discountCents: 500, contact: bia });
    await priceIs(shop, 9000);
    expect(await win(shop, 6, { discountCents: 500 })).toMatchObject({ applied: false, sale: { version: 4, pending: true } });
    expect(await kept(shop)).toMatchObject({ contact_id: "ct_1" });
    await shop.expire();
    await tendOrders(shop.store);
    expect((await win(shop, 6)).sale).toMatchObject({ version: 6, state: "waiting", itemsCents: 6500, discountCents: 500 });
  });

  it("does not stop who is completing the sale at that moment", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    // It arrives between what the confirmation read and the moment that it makes the order.
    const { quoteShipping } = shop.store;
    const during = (version: number, changes: Changes) => {
      shop.store.quoteShipping = async (...args) => {
        shop.store.quoteShipping = quoteShipping;
        await win(shop, version, changes);
        return quoteShipping(...args);
      };
    };
    during(4, { discountCents: 500 });
    expect(await refusal(await confirm(shop, sale.link))).toEqual([409, "price_changed"]);
    await win(shop, 5);
    during(6, { contact: bia });
    const requestKey = "3f0c1a52-52c4-4b1e-9d59-0d5b1a6a9c11";
    const access = await confirmed(shop, sale.link, { requestKey });
    expect((await win(shop, 7)).sale).toMatchObject({ state: "paying", order: access.number });
    // The same request again, after the version moved, is still the same request.
    expect(await confirmed(shop, sale.link, { requestKey })).toEqual(access);
  });
});

describe("a version that changes nothing", () => {
  it("keeps the price and the days of a link that holds", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    const before = await kept(shop);
    await priceIs(shop, 9000);
    expect(await win(shop, 4)).toEqual({ applied: true, sale: { ...sale, version: 4 } });
    expect(await kept(shop)).toEqual({ ...before, version: 4 });
  });

  it("renews the price and the days of a link that expired, at the same address", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    await expireLink(shop);
    await priceIs(shop, 9000);
    expect((await win(shop, 4)).sale).toEqual({ ...sale, version: 4, itemsCents: 9000 });
    expect((await open(shop, sale.link)).problem).toBeNull();
  });

  it("is one with the same candles in another order", async () => {
    const shop = await createTestStore();
    const other = { variantId: await shop.size("clara-manha"), quantity: 1 };
    const [one] = candles(shop, 1);
    const { sale } = await win(shop, 3, { items: [one, other] });
    await priceIs(shop, 9000);
    expect((await win(shop, 4, { items: [other, one] })).sale.itemsCents).toBe(sale.itemsCents);
  });
});

describe("a version that says when somebody last asked for new prices", () => {
  const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
  /** A sale of version 3 at R$ 65 whose link expired, and the candle costs R$ 90 now. */
  async function expired(changes: Changes = {}) {
    const shop = await createTestStore();
    await win(shop, 3, changes);
    await expireLink(shop);
    await priceIs(shop, 9000);
    return shop;
  }
  const old = { itemsCents: 6500, problem: "link_expired" };
  const renewed = { itemsCents: 9000, problem: null };

  it("renews an expired link when the time is another one, also with another contact", async () => {
    const shop = await expired({ renewedAt: minutesFromNow(-9) });
    expect((await win(shop, 4, { renewedAt: minutesFromNow(-1), contact: bia })).sale).toMatchObject(renewed);
    expect(await kept(shop)).toMatchObject({ contact_id: "ct_2" });
  });

  it("renews when the version that asked never came, and a later one only says that the link was sent", async () => {
    const shop = await expired({ renewedAt: null });
    // Version 4 renewed, and was skipped.
    expect((await win(shop, 5, { renewedAt: minutesFromNow(-2), linkSentAt: minutesFromNow(-1) })).sale).toMatchObject(renewed);
  });

  it.each<[string, Changes]>([
    ["nobody asked", { renewedAt: null }],
    ["it is the same time", { renewedAt: "2026-12-22T19:30:00Z" }],
    ["it is the same time of another zone", { renewedAt: "2026-12-22T16:30:00.000-03:00" }],
    ["the link was sent", { renewedAt: "2026-12-22T19:30:00Z", linkSentAt: "2026-12-22T20:00:00Z" }],
    ["the contact was corrected", { renewedAt: "2026-12-22T19:30:00Z", contact: { id: "ct_1", name: "Ana S. Souza" } }],
  ])("leaves an expired link as it is when %s", async (_, changes) => {
    const shop = await expired({ renewedAt: "2026-12-22T19:30:00Z" });
    expect(await win(shop, 4, changes)).toMatchObject({ applied: true, sale: { version: 4, ...old } });
    expect((await win(shop, 5, { renewedAt: "2026-12-22T19:30:00Z" })).sale).toMatchObject(old);
    expect((await win(shop, 6, { renewedAt: minutesFromNow(1) })).sale).toMatchObject(renewed);
  });

  it("answers a request once, also when the link still held", async () => {
    const shop = await createTestStore();
    await win(shop, 3, { renewedAt: null });
    const before = await kept(shop);
    await priceIs(shop, 9000);
    const renewedAt = minutesFromNow(1);
    expect((await win(shop, 4, { renewedAt })).sale).toMatchObject({ itemsCents: 6500, problem: null });
    expect((await kept(shop)).agreed_at).toEqual(before.agreed_at);
    await expireLink(shop);
    expect((await win(shop, 5, { renewedAt })).sale).toMatchObject(old);
    const again = minutesFromNow(2);
    expect((await win(shop, 6, { renewedAt: again })).sale).toMatchObject(renewed);
    await expireLink(shop);
    expect((await win(shop, 7, { renewedAt: again })).sale).toMatchObject({ ...old, itemsCents: 9000 });
  });

  it("does not take for new a request from before the field, which the older rule answered", async () => {
    const shop = await expired();
    const answered = minutesFromNow(-1);
    expect((await win(shop, 4)).sale).toMatchObject(renewed);
    // Another 31 days go by for the sale and for the request.
    await shop.database.query("UPDATE won_sales SET agreed_at = now() - interval '31 days'");
    const then = new Date(Date.parse(answered) - 31 * 24 * 60 * 60_000).toISOString();
    await priceIs(shop, 9900);
    expect((await win(shop, 5, { renewedAt: then })).sale).toMatchObject({ ...old, itemsCents: 9000 });
    expect((await win(shop, 6, { renewedAt: minutesFromNow(0) })).sale).toMatchObject({ itemsCents: 9900, problem: null });
  });

  it("goes by the older rule without the time, and does not forget the one it has", async () => {
    const renewedAt = "2026-12-22T19:30:00Z";
    const shop = await expired({ renewedAt });
    expect((await win(shop, 4, { contact: bia })).sale).toMatchObject(old);
    expect((await win(shop, 5, { contact: bia })).sale).toMatchObject(renewed);
    await expireLink(shop);
    expect((await win(shop, 6, { renewedAt, contact: bia })).sale).toMatchObject({ ...old, itemsCents: 9000 });
  });

  it("renews by itself with other terms, or when it is won again", async () => {
    const shop = await expired({ renewedAt: null });
    expect((await win(shop, 4, { renewedAt: null, discountCents: 100 })).sale).toMatchObject(renewed);
    await priceIs(shop, 9900);
    await lose(shop, 5);
    expect((await win(shop, 6, { renewedAt: null, discountCents: 100 })).sale).toMatchObject({ itemsCents: 9900, problem: null });
  });

  it("never changes the prices of what was paid", async () => {
    const received = { received: true, receivedCents: 6500 };
    const shop = await expired(received);
    expect((await win(shop, 4, { ...received, renewedAt: minutesFromNow(1) })).sale).toMatchObject({ itemsCents: 6500, problem: null });
    const site = await paid();
    await expireLink(site.shop);
    await priceIs(site.shop, 9000);
    expect((await win(site.shop, 4, { renewedAt: minutesFromNow(1) })).sale).toMatchObject({ state: "ordered", itemsCents: 6500, problem: null });
  });

  it("waits for a payment that is open, and renews when it does not come", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3, { renewedAt: null });
    await confirmed(shop, sale.link);
    await expireLink(shop);
    await priceIs(shop, 9000);
    const renewedAt = minutesFromNow(1);
    expect(await win(shop, 4, { renewedAt })).toMatchObject({ applied: false, sale: { state: "paying", pending: true, itemsCents: 6500 } });
    expect((await win(shop, 5, { renewedAt, linkSentAt: renewedAt })).sale).toMatchObject({ pending: true });
    await shop.expire();
    await tendOrders(shop.store);
    expect((await win(shop, 6, { renewedAt })).sale).toMatchObject({ state: "waiting", ...renewed });
  });
});

describe("what is said about a sale and changes nothing in it", () => {
  const requestId = "7f0c2b9e-6a51-4d0b-9a3e-2f4f5b1f9c11";
  const time = "2026-12-22T19:30:00.000Z";
  const marks = async ({ database }: Shop) =>
    (await database.query("SELECT request_id, renewed_at, link_sent_at FROM won_sales")).rows[0];

  it("is kept as the last version says, while a version waits and after the payment too", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3, { requestId, renewedAt: time, linkSentAt: time });
    const all = { request_id: requestId, renewed_at: new Date(time), link_sent_at: new Date(time) };
    expect(await marks(shop)).toEqual(all);
    await win(shop, 4, { requestId: null, renewedAt: null });
    expect(await marks(shop)).toEqual({ ...all, request_id: null, link_sent_at: null });
    const access = await confirmed(shop, sale.link);
    await win(shop, 5, { discountCents: 500, requestId });
    expect(await marks(shop)).toMatchObject({ request_id: requestId, link_sent_at: null });
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    await win(shop, 6, { requestId, linkSentAt: time });
    expect(await marks(shop)).toEqual(all);
    await win(shop, 5, {});
    expect(await marks(shop)).toEqual(all);
  });

  it.each([
    ["requestId", "abc"],
    ["requestId", 5],
    ["renewedAt", "ontem"],
    ["renewedAt", "2026-12-22T19:30:00"],
    ["renewedAt", 1797967800],
    ["renewedAt", "2026-02-30T10:00:00Z"],
    ["linkSentAt", "2026-13-45T19:30:00Z"],
  ])("refuses the version when %s is %s", async (field, value) => {
    const shop = await createTestStore();
    expect(await refusedFor(shop, 3, { [field]: value })).toEqual([400, `data.${field}`]);
    expect(await shop.count("won_sales")).toBe(0);
  });
});

describe("a version with other terms", () => {
  it.each<[string, Changes, number]>([
    ["quantity", { items: "two" }, 18000],
    ["discount", { discountCents: 100 }, 9000],
    ["shipping", { shippingCents: 0 }, 9000],
  ])("brings the prices and the days of now before the payment: %s", async (_, changes, itemsCents) => {
    const shop = await createTestStore();
    await win(shop, 3);
    await expireLink(shop);
    await priceIs(shop, 9000);
    const items = changes.items ? candles(shop, 2) : candles(shop, 1);
    expect((await win(shop, 4, { ...changes, items, contact: bia })).sale).toMatchObject({ itemsCents, problem: null });
  });

  it.each<[string, Changes]>([
    ["quantity", { items: "two" }],
    ["discount", { discountCents: 100 }],
    ["shipping", { shippingCents: 0 }],
    ["received", { received: true, receivedCents: 6500 }],
  ])("asks for a person after the payment, until what was paid comes again: %s", async (_, changes) => {
    const { shop, access } = await paid();
    const other = changes.items ? { items: candles(shop, 2) } : changes;
    expect((await win(shop, 4, other)).sale).toMatchObject({ version: 4, order: access.number, itemsCents: 6500, problem: "changed_after_order" });
    // Another contact is no news of the terms: the mark stays, and no email leaves again.
    expect((await win(shop, 5, { ...other, contact: bia })).sale.problem).toBe("changed_after_order");
    expect(await warnings(shop)).toBe(1);
    await priceIs(shop, 9000);
    expect((await win(shop, 6)).sale).toMatchObject({ version: 6, problem: null, itemsCents: 6500 });
  });

  it("compares with the last version after the payment too, and not only with what was paid", async () => {
    const { shop } = await paid();
    await win(shop, 4, { discountCents: 3250 });
    await priceIs(shop, 5000);
    expect((await win(shop, 5, { discountCents: 3250, contact: bia })).sale).toMatchObject({ version: 5, problem: "changed_after_order" });
    expect(await refusedFor(shop, 6, { discountCents: 3249 })).toEqual([400, "data.discountCents"]);
  });
});

describe("the prices of a sale whose money came without the site", () => {
  const received = (cents: number) => ({ received: true, receivedCents: cents });

  it("stay with another quantity, and with a link that expired", async () => {
    const shop = await createTestStore();
    await win(shop, 3, received(6500));
    await priceIs(shop, 9000);
    expect(await refusedFor(shop, 4, { ...received(18000), items: candles(shop, 2) })).toEqual([400, "data.receivedCents"]);
    expect((await win(shop, 4, { ...received(13000), items: candles(shop, 2) })).sale).toMatchObject({ itemsCents: 13000 });
    await expireLink(shop);
    expect((await win(shop, 5, { ...received(19500), items: candles(shop, 3) })).sale).toMatchObject({ itemsCents: 19500, problem: null });
    await expireLink(shop);
    expect((await win(shop, 6, { ...received(19500), items: candles(shop, 3) })).sale).toMatchObject({ itemsCents: 19500 });
  });

  it("are the ones that the customer saw when the money comes later", async () => {
    const shop = await createTestStore();
    await win(shop, 3);
    await expireLink(shop);
    await priceIs(shop, 9000);
    expect((await win(shop, 4, received(6500))).sale).toMatchObject({ received: true, itemsCents: 6500, problem: null });
  });

  it("are of now only for a candle that was not there", async () => {
    const shop = await createTestStore();
    const other = await shop.size("clara-manha");
    await win(shop, 3, received(6500));
    await priceIs(shop, 9000);
    await priceIs(shop, 7000, other);
    const both = { items: [...candles(shop, 1), { variantId: other, quantity: 1 }] };
    expect((await win(shop, 4, { ...both, ...received(13500) })).sale.itemsCents).toBe(13500);
    // The next version finds that candle at the price of the last one.
    await priceIs(shop, 8000, other);
    expect((await win(shop, 5, { ...both, ...received(13400), discountCents: 100 })).sale.itemsCents).toBe(13500);
  });

  it("are compared with the last version after the order too", async () => {
    const shop = await createTestStore();
    const other = await shop.size("clara-manha");
    const { sale } = await win(shop, 3, received(6500));
    await confirmed(shop, sale.link, { expected: { itemsCents: 6500, discountCents: 0, shippingCents: 0 } });
    await priceIs(shop, 7000, other);
    const both = { items: [...candles(shop, 1), { variantId: other, quantity: 1 }], ...received(13500) };
    expect((await win(shop, 4, both)).sale.problem).toBe("changed_after_order");
    await priceIs(shop, 8000, other);
    expect((await win(shop, 5, { ...both, contact: bia })).sale.problem).toBe("changed_after_order");
    expect((await win(shop, 6, received(6500))).sale.problem).toBeNull();
  });

  it("stay when it was the team who said that the money came, and no message takes that back", async () => {
    const shop = await createTestStore();
    await win(shop, 3);
    const [{ id = "" } = {}] = await shop.teamSales();
    expect((await shop.teamSale(`${id}/received`)).status).toBe(200);
    await priceIs(shop, 9000);
    expect((await win(shop, 4, { received: false, items: candles(shop, 2) })).sale).toMatchObject({ received: true, itemsCents: 13000 });
    expect((await win(shop, 5, { ...received(13000), items: candles(shop, 2) })).sale).toMatchObject({ received: true, itemsCents: 13000 });
  });

  it("is no news after the order when the team had said it first", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    const [{ id = "" } = {}] = await shop.teamSales();
    await shop.teamSale(`${id}/received`);
    await confirmed(shop, sale.link, { expected: { itemsCents: 6500, discountCents: 0, shippingCents: 0 } });
    expect((await win(shop, 4, received(6500))).sale.problem).toBeNull();
    expect((await win(shop, 5)).sale.problem).toBeNull();
  });
});

describe("a sale that was lost and won again", () => {
  it("holds again, for 30 new days and at the prices of now", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    await expireLink(shop);
    await priceIs(shop, 9000);
    await lose(shop, 4);
    // Even of another contact, which alone would renew nothing.
    expect((await win(shop, 5, { contact: bia })).sale).toEqual({ ...sale, version: 5, itemsCents: 9000 });
    expect((await open(shop, sale.link)).state).toBe("waiting");
  });

  it("keeps the prices of its last version when its money had come", async () => {
    const shop = await createTestStore();
    await win(shop, 3);
    await priceIs(shop, 7000);
    const paidFor = { received: true, receivedCents: 6500 };
    await win(shop, 4, paidFor);
    await expireLink(shop);
    await priceIs(shop, 9000);
    expect((await lose(shop, 5)).sale.problem).toBe("refund_due");
    expect(await refusedFor(shop, 6, { received: true, receivedCents: 9000 })).toEqual([400, "data.receivedCents"]);
    expect((await win(shop, 6, paidFor)).sale).toMatchObject({ state: "waiting", received: true, itemsCents: 6500, problem: null });
    expect(Date.now() - Number((await kept(shop)).agreed_at)).toBeLessThan(60_000);
  });

  it("clears the mark of a paid order when it comes back as it was paid", async () => {
    const { shop, access } = await paid();
    await priceIs(shop, 9000);
    expect((await lose(shop, 4)).sale.problem).toBe("changed_after_order");
    expect((await win(shop, 5)).sale).toMatchObject({ state: "ordered", order: access.number, problem: null });
    expect(await shop.count("orders")).toBe(1);
  });

  it("remembers the money of a version that waited for a card, when that version was lost too", async () => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    const access = await confirmed(shop, sale.link, { payment: "card" });
    shop.gateway.card = { state: "open", problem: "" };
    await shop.pay(access);
    await win(shop, 4, { received: true, receivedCents: 6500 });
    expect((await lose(shop, 5)).sale).toMatchObject({ state: "paying", pending: true });
    shop.gateway.last.payment.state = "closed";
    await shop.show(access);
    await shop.expire();
    await tendOrders(shop.store);
    expect(await open(shop, sale.link)).toMatchObject({ state: "canceled", received: true });
    await priceIs(shop, 9000);
    expect((await win(shop, 6, { received: true, receivedCents: 6500 })).sale).toMatchObject({ state: "waiting", itemsCents: 6500 });
  });

  it.each([
    ["received", (shop: Shop) => win(shop, 4, { received: true, receivedCents: 6500 }), { state: "waiting", received: true }],
    ["lost", (shop: Shop) => lose(shop, 4), { state: "canceled", received: false }],
  ])("takes no other payment once it was %s while a card was in review", async (_, tell, after) => {
    const shop = await createTestStore();
    const { sale } = await win(shop, 3);
    const access = await confirmed(shop, sale.link, { payment: "card" });
    shop.gateway.card = { state: "open", problem: "" };
    await shop.pay(access);
    expect((await tell(shop)).sale).toMatchObject({ state: "paying", pending: true });
    shop.gateway.last.payment.state = "closed";
    expect((await shop.show(access)).status).toBe("awaiting_payment");
    const headers = { "x-order-key": access.key };
    expect(await refusal(await shop.post(`/orders/${access.number}/payment`, {}, headers))).toEqual([409, "not_awaiting"]);
    expect(await refusal(await shop.pay(access))).toEqual([409, "not_awaiting"]);
    await settleSales(shop.store);
    expect((await shop.show(access)).status).toBe("canceled");
    expect(await open(shop, sale.link)).toMatchObject(after);
  });
});

describe("a change that somebody looked at", () => {
  const check = (shop: Shop, { number }: OrderAccess, version: unknown, checked: unknown = true) => shop.team(number, "checked", { version, checked });
  const asks = async (shop: Shop, { number }: OrderAccess) => (await shop.teamOrder(number)).card;

  it("leaves the board, with its line in the history, and can be taken back", async () => {
    const { shop, access } = await paid();
    await win(shop, 4, { discountCents: 100 });
    expect(await asks(shop, access)).toMatchObject({ alert: true, sale: { changed: true, version: 4 } });
    expect((await check(shop, access, 4)).status).toBe(200);
    await check(shop, access, 4);
    expect(await asks(shop, access)).toMatchObject({ alert: false, sale: { changed: false } });
    // superbaileys still hears that they differ, as the contract says.
    expect((await win(shop, 4)).sale.problem).toBe("changed_after_order");
    await check(shop, access, 4, false);
    const { card, history } = await shop.teamOrder(access.number);
    expect(card.sale?.changed).toBe(true);
    expect(history.map(({ by, changes }) => [by, changes[0]?.field, changes[0]?.to])).toEqual([["Bia", "saleChecked", false], ["Bia", "saleChecked", true]]);
  });

  it("asks again, with an email, only for something else", async () => {
    const { shop, access } = await paid();
    await win(shop, 4, { discountCents: 100 });
    await check(shop, access, 4);
    await win(shop, 5, { discountCents: 100, contact: bia });
    expect((await asks(shop, access)).sale).toMatchObject({ changed: false, version: 5 });
    expect(await warnings(shop)).toBe(1);
    await win(shop, 6, { discountCents: 200 });
    expect((await asks(shop, access)).sale?.changed).toBe(true);
    expect(await warnings(shop)).toBe(2);
    // Nobody looked at the last one, so the next is part of the same warning.
    await win(shop, 7, { discountCents: 300 });
    expect(await warnings(shop)).toBe(2);
    await check(shop, access, 7);
    await lose(shop, 8);
    expect((await asks(shop, access)).sale?.changed).toBe(true);
    expect(await warnings(shop)).toBe(3);
  });

  it("is forgotten once what was paid comes back", async () => {
    const { shop, access } = await paid();
    await win(shop, 4, { discountCents: 100 });
    await check(shop, access, 4);
    await win(shop, 5);
    expect(await refusal(await check(shop, access, 5))).toEqual([409, "not_now"]);
    await win(shop, 6, { discountCents: 100 });
    expect((await asks(shop, access)).sale?.changed).toBe(true);
    expect(await warnings(shop)).toBe(2);
  });

  it("is only of the version that was on the page", async () => {
    const { shop, access } = await paid();
    await win(shop, 4, { discountCents: 100 });
    await win(shop, 5, { discountCents: 200 });
    expect(await refusal(await check(shop, access, 4))).toEqual([409, "changed_elsewhere"]);
    expect(await refusal(await check(shop, access, "5", 1))).toEqual([400, "invalid", { version: "invalid", checked: "invalid" }]);
    expect((await asks(shop, access)).sale?.changed).toBe(true);
    expect(await refusal(await check(shop, await shop.paidOrder(), 1))).toEqual([409, "not_now"]);
  });

  it("is possible for one that changed before the terms were kept", async () => {
    const { shop, access } = await paid();
    await win(shop, 4, { discountCents: 100 });
    await shop.database.query("UPDATE won_sales SET late_terms = ''");
    expect((await asks(shop, access)).sale?.changed).toBe(true);
    await check(shop, access, 4);
    expect(await asks(shop, access)).toMatchObject({ alert: false, sale: { changed: false } });
  });
});
