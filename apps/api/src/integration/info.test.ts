import { describe, expect, it } from "vitest";
import { createTestStore, crmReadKey } from "../store/store.testing.ts";
import type { describeStore } from "./info.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;
type Info = ReturnType<typeof describeStore>;

const read = ({ api }: Shop, key = crmReadKey) => api.request("/api/integration/info", { headers: { authorization: `Bearer ${key}` } });
const infoOf = async (shop: Shop) => (await (await read(shop)).json()) as Info;

describe("what the store says of itself", () => {
  it("tells its contract, its limits and which store it is", async () => {
    const shop = await createTestStore();
    const info = {
      contract: "1",
      name: "Romantize",
      test: true,
      currency: "BRL",
      limits: { maxItems: 20, maxQuantity: 10, maxDiscountPercent: 50, linkDays: 30 },
    };
    expect(await infoOf(shop)).toEqual(info);
    shop.store.test = false;
    expect(await infoOf(shop)).toEqual({ ...info, test: false });
    expect((await read(shop, "another")).status).toBe(401);
  });

  it("is shut without a key to read", async () => {
    const { createApi } = await import("../app.ts");
    const { store, database } = await createTestStore();
    expect((await createApi(database, { store }).request("/api/integration/info")).status).toBe(503);
  });

  it("tells the limits that a sale really has", async () => {
    const shop = await createTestStore();
    const { maxItems, maxQuantity, maxDiscountPercent, linkDays } = (await infoOf(shop)).limits;
    const { rows } = await shop.database.query<{ id: string }>(
      `INSERT INTO product_sizes (product_id, label, price_cents, position)
       SELECT product_id, 'Tamanho ' || n, 1000, 100 + n FROM product_sizes, generate_series(1, $2::integer) AS n WHERE id = $1 RETURNING id`,
      [shop.sizeId, maxItems + 1],
    );
    const items = rows.map(({ id }) => ({ variantId: id, quantity: 1 }));
    let version = 1;
    const send = async (changes: Record<string, unknown>) => {
      const response = await shop.event("sale.won", shop.won({ version: version++, ...changes }));
      return response.status === 200 ? "taken" : ((await response.json()) as { field: string }).field;
    };
    const some = (quantity: number) => [{ variantId: shop.sizeId, quantity }];
    expect(await send({ items: items.slice(0, maxItems) })).toBe("taken");
    expect(await send({ items })).toBe("data.items");
    expect(await send({ items: some(maxQuantity) })).toBe("taken");
    expect(await send({ items: some(maxQuantity + 1) })).toBe("data.items.0.quantity");
    const most = (6500 * maxDiscountPercent) / 100;
    expect(await send({ discountCents: most })).toBe("taken");
    expect(await send({ discountCents: most + 1 })).toBe("data.discountCents");

    const problemAfter = async (time: string) => {
      await shop.database.query("UPDATE won_sales SET agreed_at = now() - $1::interval", [time]);
      const answer = await shop.api.request("/api/integration/sales/deal_88", { headers: { authorization: `Bearer ${crmReadKey}` } });
      return ((await answer.json()) as { problem: string | null }).problem;
    };
    expect(await problemAfter(`${linkDays - 1} days 23 hours`)).toBeNull();
    expect(await problemAfter(`${linkDays} days 1 minute`)).toBe("link_expired");
  });
});

describe("the fields that superbaileys may not know", () => {
  it("takes a sale of a contact that never came, with nothing known of it", async () => {
    const shop = await createTestStore();
    const contact = { id: "ct_unknown", name: null, whatsapp: null, email: null };
    expect(await shop.taken(shop.event("sale.won", shop.won({ contact })))).toMatchObject({ applied: true, sale: { state: "waiting" } });
    const { rows } = await shop.database.query("SELECT contact_id, name, whatsapp, email FROM won_sales");
    expect(rows).toEqual([{ contact_id: "ct_unknown", name: "", whatsapp: "", email: "" }]);
    expect(await shop.count("contacts")).toBe(0);
  });

  it("takes a contact with nothing but its id", async () => {
    const shop = await createTestStore();
    const response = await shop.event("contact.changed", { id: "ct_1", version: 1, name: null, whatsapp: null, email: null });
    expect([response.status, await response.json()]).toEqual([200, { applied: true }]);
    const { rows } = await shop.database.query("SELECT external_id, name, whatsapp, email FROM contacts");
    expect(rows).toEqual([{ external_id: "ct_1", name: "", whatsapp: "", email: "" }]);
  });

  it("does not know the old names", async () => {
    const shop = await createTestStore();
    const response = await shop.event("sale.won", shop.won({ items: [{ sizeId: shop.sizeId, quantity: 1 }] }));
    expect([response.status, await response.json()]).toEqual([400, { error: "invalid", field: "data.items.0.variantId" }]);
  });
});
