import { afterEach, describe, expect, it, vi } from "vitest";
import { readCatalog } from "../catalog.ts";
import { createTestStore, crmReadKey } from "../store/store.testing.ts";
import { settleSales } from "../store/sales.ts";
import { followParcels } from "../store/parcels.ts";
import { returnMoney } from "../store/refunds.ts";
import { feedKey, sendSecret, simulatedCrm } from "./crm.testing.ts";
import { retryOrders, sendOrders } from "./outbox.ts";
import { readIntegration } from "./settings.ts";
import { secretKey } from "./signature.ts";
import { forgetMessages, work } from "./work.ts";

let close = async () => {};
afterEach(() => close());

async function connected(options?: Parameters<typeof createTestStore>[0]) {
  const shop = await createTestStore(options);
  const crm = await simulatedCrm();
  close = crm.close;
  const send = { url: crm.url, key: secretKey(sendSecret) as Buffer };
  const round = () => sendOrders(shop.store, { send }, Date.now() + 60_000);
  /** Makes the next try of every order come now. */
  const wait = (since = "1 minute") =>
    shop.database.query(
      `UPDATE order_sends SET next_at = now(), failing_since = CASE WHEN failing_since IS NOT NULL THEN now() - interval '${since}' END`,
    );
  const read = (path: string, key = crmReadKey) =>
    shop.api.request(`/api/integration${path}`, { headers: { authorization: `Bearer ${key}` } });
  return { shop, crm, round, wait, read };
}

describe("telling superbaileys of the orders", () => {
  it("sends the whole order after each change, signed, and nothing while it stays the same", async () => {
    const { shop, crm, round } = await connected();
    const { number } = await shop.order();
    await round();
    await round();
    expect(crm.received).toHaveLength(1);
    expect(crm.received[0]).toMatchObject({
      type: "order.changed",
      data: {
        number,
        test: true,
        saleId: null,
        contactId: null,
        status: "awaiting_payment",
        stage: null,
        paidAt: null,
        customer: { name: "Ana Souza", whatsapp: "5548936182576", email: "ana@example.com" },
        items: [{ variantId: shop.sizeId, name: "Calma", variant: "170 g", quantity: 1, priceCents: 6500 }],
        currency: "BRL",
        itemsCents: 6500,
        discountCents: 0,
        shippingCents: 1890,
        totalCents: 8390,
        payment: null,
        delivery: "carrier",
        tracking: null,
        withdrawalAskedAt: null,
        refund: null,
        panelUrl: `https://loja.test/admin/pedidos/${number}`,
      },
    });
    const { data, id } = crm.received[0] ?? { data: {} as Record<string, unknown>, id: "" };
    expect(id).toBe(`order_${number}_${data.version}`);
    const text = JSON.stringify(data);
    for (const secret of ["52998224725", "529.982", "Paulista", "01310", "key"]) expect(text).not.toContain(secret);
  });

  it("tells when the customer asked to cancel, and when the order was kept", async () => {
    const { shop, crm, round } = await connected();
    const access = await shop.paidOrder();
    await round();
    await shop.withdraw(access);
    await round();
    await shop.teamOrder(access.number, "kept", {});
    await round();
    expect(crm.received.map(({ data }) => [data.status, data.withdrawalAskedAt])).toEqual([
      ["paid", null],
      ["paid", expect.stringMatching(/^20/)],
      ["paid", null],
    ]);
  });

  it("follows an order from the payment to the return of the money, with a higher version each time", async () => {
    const { shop, crm, round } = await connected();
    const { number } = await shop.paidOrder();
    await round();
    await shop.team(number, "preparing", {});
    await round();
    await shop.team(number, "sent", { carrier: "Correios PAC", tracking: "AA123" });
    await round();
    await shop.team(number, "sent", { carrier: "Correios PAC", tracking: "AA124" });
    await round();
    await shop.team(number, "delivered", { delivered: true });
    await round();
    shop.gateway.keeps = true;
    await shop.teamOrder(number, "cancel", { stage: "delivered" });
    await round();
    await shop.database.query("UPDATE refunds SET next_at = now()");
    await shop.database.query("UPDATE payments SET checked_at = now() - interval '1 hour'");
    await returnMoney(shop.store);
    await followParcels(shop.store);
    await round();
    shop.gateway.last.payment.state = "refunded";
    await shop.notice(shop.gateway.last.id);
    await round();
    expect(crm.received.map(({ data }) => [data.status, data.stage, data.payment, (data.tracking as { code: string } | null)?.code ?? null, data.refund])).toEqual([
      ["paid", "paid", "pix", null, null],
      ["paid", "preparing", "pix", null, null],
      ["paid", "sent", "pix", "AA123", null],
      ["paid", "sent", "pix", "AA124", null],
      ["paid", "delivered", "pix", "AA124", null],
      ["canceled", null, "pix", null, { state: "waiting", cents: 8390 }],
      ["canceled", null, "pix", null, { state: "done", cents: 8390 }],
    ]);
    const versions = crm.received.map(({ data }) => Number(data.version));
    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("names the sale, and sends nothing about a sale or a contact", async () => {
    const { shop, crm, round } = await connected();
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ received: true, receivedCents: 6500 })));
    await round();
    expect(crm.received).toEqual([]);
    const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 0 } });
    await shop.saleCall(sale.link, "/order", form);
    await round();
    expect(crm.received).toMatchObject([{ data: { saleId: "deal_88", contactId: "ct_1", status: "paid", payment: "outside" } }]);
  });

  it("tries again later with the same id, and stops the round when nobody answers", async () => {
    const { shop, crm, round, wait } = await connected();
    await shop.order();
    await shop.order({ email: "outra@example.com" });
    for (const status of [0, 429, 503]) {
      crm.answer = status;
      crm.received.length = 0;
      await wait();
      expect(await round()).toBe(false);
      expect(crm.received).toHaveLength(1);
    }
    crm.answer = 200;
    crm.received.length = 0;
    // The one that was tried waits for its time.
    await shop.database.query("UPDATE order_sends SET next_at = now() + interval '1 minute' WHERE attempts > 0");
    await wait();
    expect(await round()).toBe(true);
    expect(new Set(crm.received.map(({ id }) => id)).size).toBe(2);
    const { rows } = await shop.database.query("SELECT DISTINCT message_id FROM integration_messages");
    expect(rows).toHaveLength(2);
  });

  it("waits 1, 2, 4... minutes, up to an hour", async () => {
    const { shop, crm, round } = await connected();
    await shop.order();
    crm.answer = 500;
    const waits: number[] = [];
    for (let count = 0; count < 8; count++) {
      await shop.database.query("UPDATE order_sends SET next_at = now()");
      await round();
      const { rows } = await shop.database.query<{ minutes: number }>(
        "SELECT round(extract(epoch FROM next_at - now()) / 60)::integer AS minutes FROM order_sends",
      );
      waits.push(rows[0]?.minutes ?? 0);
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
  });

  it("goes past an order that is refused, and does not follow a redirect", async () => {
    const { shop, crm, round } = await connected();
    const first = await shop.order();
    await shop.order({ email: "outra@example.com" });
    crm.headers = { location: `${crm.url}/elsewhere` };
    crm.answer = ({ data }) => (data.number === first.number ? 302 : 200);
    expect(await round()).toBe(true);
    expect(crm.received).toHaveLength(2);
    const { rows } = await shop.database.query("SELECT result, problem FROM integration_messages ORDER BY id");
    expect(rows).toEqual([{ result: "failed", problem: "resposta 302" }, { result: "sent", problem: "" }]);
  });

  it("stops after 3 days, tells the team once, and starts again by hand or with a new change", async () => {
    const { shop, crm, round, wait } = await connected();
    const { number } = await shop.order();
    await shop.order({ email: "outra@example.com" });
    crm.answer = 400;
    await round();
    await wait("71 hours");
    await round();
    expect(await shop.database.query("SELECT 1 FROM order_sends WHERE stopped_at IS NOT NULL")).toMatchObject({ rows: [] });
    await wait("73 hours");
    await round();
    await wait("74 hours");
    crm.received.length = 0;
    await round();
    expect(crm.received).toEqual([]);
    const { rows } = await shop.database.query("SELECT recipient FROM outbox_emails WHERE key LIKE 'integration-%'");
    expect(rows).toEqual([{ recipient: "loja@romantize.test" }]);

    crm.answer = 200;
    await shop.team(number, "cancel", { stage: "awaiting_payment" });
    await round();
    expect(crm.received).toMatchObject([{ data: { number, status: "canceled" } }]);
    await retryOrders(shop.store);
    await round();
    expect(crm.received).toHaveLength(2);
  });

  it("is simulated in test without an address, and tells everything once there is one", async () => {
    const { shop, crm, round } = await connected();
    await shop.order();
    await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
    await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
    const { rows } = await shop.database.query("SELECT direction, type, subject, result FROM integration_messages");
    expect(rows).toEqual([{ direction: "out", type: "order.changed", subject: "1001", result: "simulated" }]);
    await round();
    await round();
    expect(crm.received).toHaveLength(1);
  });

  it("starts again, when asked, an order that was simulated before it stopped", async () => {
    const { shop, crm, round, wait } = await connected();
    await shop.order();
    await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
    crm.answer = 400;
    await round();
    await wait("73 hours");
    await round();
    crm.answer = 200;
    const before = crm.received.length;
    await round();
    expect(crm.received).toHaveLength(before);
    await retryOrders(shop.store);
    await round();
    expect(crm.received).toHaveLength(before + 1);
  });

  it("keeps a real order waiting while there is no address", async () => {
    const { shop, crm, round } = await connected({ test: false });
    await shop.order();
    await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
    expect(await shop.count("integration_messages")).toBe(0);
    await round();
    expect(crm.received).toMatchObject([{ data: { test: false } }]);
  });
});

describe("the settings", () => {
  const all = {
    SITE_URL: "https://romantize.com",
    INTEGRATION_RECEIVE_SECRET: sendSecret,
    INTEGRATION_SEND_SECRET: sendSecret,
    INTEGRATION_READ_KEY: "a".repeat(24),
    INTEGRATION_FEED_KEY: "b".repeat(24),
    INTEGRATION_URL: "https://crm.test/orders",
    INTEGRATION_FEED_URL: "https://crm.test/feed",
  };

  it("send only to an https address, and never from a copy of the real store", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readIntegration(all, { test: false })).toMatchObject({ send: { url: all.INTEGRATION_URL }, feed: { url: all.INTEGRATION_FEED_URL } });
    expect(warn).not.toHaveBeenCalled();
    const copy = { ...all, SITE_URL: "https://beta.romantize.com" };
    expect(readIntegration(copy, { test: false })).toMatchObject({ send: null, feed: null });
    expect(readIntegration(copy, { test: true }).send).not.toBeNull();
    const plain = { ...all, INTEGRATION_URL: "http://crm.test/orders", INTEGRATION_FEED_URL: "crm.test" };
    expect(readIntegration(plain, { test: true })).toMatchObject({ send: null, feed: null });
    const weak = { ...all, INTEGRATION_READ_KEY: "short", INTEGRATION_FEED_KEY: "short", INTEGRATION_RECEIVE_SECRET: "whsec_c2hvcnQ=" };
    expect(readIntegration(weak, { test: true })).toMatchObject({ readKey: null, feed: null, receiveKey: null });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/crm\.test|c2hvcnQ|: "short/);
    warn.mockRestore();
    expect(readIntegration({}, { test: true })).toEqual({ receiveKey: null, readKey: null, send: null, feed: null, messages: false, sales: false });
  });

  it("asks for sales only when that is turned on by itself", () => {
    const { INTEGRATION_URL, INTEGRATION_SEND_SECRET } = all;
    const read = (env: NodeJS.ProcessEnv) => {
      const { sales, messages } = readIntegration({ INTEGRATION_URL, INTEGRATION_SEND_SECRET, ...env }, { test: true });
      return [sales, messages];
    };
    expect([read({}), read({ INTEGRATION_SALES: "on" }), read({ INTEGRATION_MESSAGES: "on" })]).toEqual([[false, false], [true, false], [false, true]]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(readIntegration({ INTEGRATION_SALES: "on" }, { test: true }).sales).toBe(false);
    expect(warn.mock.calls.flat().join()).toContain("INTEGRATION_SALES");
    warn.mockRestore();
  });

  it("sends messages only when that is turned on by itself, and what it needs works", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const send = { INTEGRATION_URL: "https://crm.test/orders", INTEGRATION_SEND_SECRET: sendSecret };
    const messages = (env: object) => readIntegration({ ...env } as NodeJS.ProcessEnv, { test: true }).messages;
    expect([messages(send), messages({ ...send, INTEGRATION_MESSAGES: "" })]).toEqual([false, false]);
    expect(warn).not.toHaveBeenCalled();
    expect(messages({ ...send, INTEGRATION_MESSAGES: "on" })).toBe(true);
    expect(warn).not.toHaveBeenCalled();
    for (const env of [{ ...send, INTEGRATION_MESSAGES: "true" }, { INTEGRATION_MESSAGES: "on" }, { ...send, INTEGRATION_URL: "http://crm.test", INTEGRATION_MESSAGES: "on" }]) {
      warn.mockClear();
      expect(messages(env)).toBe(false);
      expect(warn.mock.calls.flat().join()).toContain("INTEGRATION_MESSAGES");
    }
    warn.mockRestore();
  });
});

describe("reading the store", () => {
  it("gives the orders that changed after a version, the oldest change first", async () => {
    const { shop, read } = await connected();
    const [first, second] = [await shop.order(), await shop.order({ email: "outra@example.com" })];
    const all = (await (await read("/orders")).json()) as { orders: { number: number; version: number }[]; next: string };
    expect(all.orders.map(({ number }) => number)).toEqual([first.number, second.number]);
    expect(all.next).toBe(String(all.orders[1]?.version));
    expect(await (await read(`/orders?after=${all.next}`)).json()).toEqual({ orders: [], next: all.next });
    await shop.team(first.number, "cancel", { stage: "awaiting_payment" });
    expect(await (await read(`/orders?after=${all.next}`)).json()).toMatchObject({ orders: [{ number: first.number, status: "canceled" }] });
    // From the start, each order comes once, where its last change is.
    const again = (await (await read("/orders?after=0")).json()) as typeof all;
    expect(again.orders.map(({ number }) => number)).toEqual([second.number, first.number]);
    expect((await read("/orders?after=x")).status).toBe(400);
    expect((await read("/orders", "another")).status).toBe(401);
  });

  it.each([
    ["(48) 93618-2576", "5548936182576"],
    ["48 3222-1111", "554832221111"],
  ])("gives the WhatsApp typed as %s with the 55, in the message too", async (whatsapp, digits) => {
    const { shop, crm, round, read } = await connected();
    await shop.order({ whatsapp });
    await round();
    expect(crm.received).toMatchObject([{ data: { customer: { whatsapp: digits } } }]);
    expect(await (await read("/orders")).json()).toMatchObject({ orders: [{ customer: { whatsapp: digits } }] });
  });

  it.each(["", "48", "12025550123"])("gives null for the WhatsApp %j, which is not valid", async (whatsapp) => {
    const { shop, crm, round, read } = await connected();
    await shop.order();
    await shop.database.query("UPDATE orders SET whatsapp = $1", [whatsapp]);
    await round();
    expect(crm.received).toMatchObject([{ data: { customer: { whatsapp: null } } }]);
    expect(await (await read("/orders")).json()).toMatchObject({ orders: [{ customer: { whatsapp: null } }] });
  });

  it("gives 100 at a time", async () => {
    const { shop, read } = await connected();
    await shop.order();
    await shop.database.query(
      `INSERT INTO orders (access_key, request_key, request_hash, test, status, name, email, whatsapp, cpf, cep, street, street_number,
         complement, district, city, state, items_cents, shipping_cents, total_cents, shipping_service, shipping_name, shipping_days, expires_at)
       SELECT 'k', gen_random_uuid(), 'h', true, 'expired', 'n', 'e', 'w', 'c', 'c', 's', '1', '', 'd', 'c', 'SC', 1, 0, 1, '1', 'PAC', 1, now()
       FROM generate_series(1, 120)`,
    );
    const pages = [];
    let after = "0";
    for (let count = 0; count < 3; count++) {
      const page = (await (await read(`/orders?after=${after}`)).json()) as { orders: { number: number }[]; next: string };
      pages.push(page.orders);
      after = page.next;
    }
    expect(pages.map((page) => page.length)).toEqual([100, 21, 0]);
    expect(new Set(pages.flat().map(({ number }) => number)).size).toBe(121);
  });

  it("gives what can be sold, with the price and the units of now", async () => {
    const { shop, read } = await connected({ stock: 1 });
    await shop.database.query("UPDATE products SET tracks_stock = false WHERE slug <> 'calma'");
    await shop.order();
    const { products } = (await (await read("/products")).json()) as { products: { variantId: string; name: string; available: number | null }[] };
    expect(products.find(({ variantId }) => variantId === shop.sizeId)).toEqual({
      variantId: shop.sizeId,
      name: "Calma",
      variant: "170 g",
      priceCents: 6500,
      status: "sold_out",
      available: 0,
      description: "Aroma: Lavanda Francesa.\nColeção: Pequenos Rituais.\nDescanso, desacelerar, noite. Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.",
      imageUrl: "https://loja.test/assets/calma-170.jpg",
      productUrl: "https://loja.test/velas/calma?tamanho=170-g",
    });
    expect(products.some(({ available }) => available === null)).toBe(true);
    shop.store.sells = false;
    const off = (await (await read("/products")).json()) as { products: { status: string }[] };
    expect(new Set(off.products.map(({ status }) => status))).toEqual(new Set(["off"]));
    expect((await read("/products", "another")).status).toBe(401);
  });

  it("describes a candle as its page does, in 1,000 characters at most", async () => {
    const { shop, read } = await connected();
    const described = async (description: string, scent = "Lavanda Francesa") => {
      await shop.database.query("UPDATE products SET description = $1, scent = $2, mood = 'Descanso' WHERE slug = 'calma'", [description, scent]);
      const { products } = (await (await read("/products")).json()) as { products: { variantId: string; description: string }[] };
      return products.find(({ variantId }) => variantId === shop.sizeId)?.description ?? "";
    };
    expect(await described("Um.\nDois.")).toBe("Aroma: Lavanda Francesa.\nColeção: Pequenos Rituais.\nDescanso.\nUm.\nDois.");
    expect(await described("Um.", "")).toBe("Coleção: Pequenos Rituais.\nDescanso.\nUm.");
    expect(await described("# Título\n<b>Vela</b> de **algodão**, _leve_\n- [Veja](https://x.y) `isto`", "")).toBe(
      "Coleção: Pequenos Rituais.\nDescanso.\nTítulo\nVela de algodão, leve\nVeja isto",
    );
    expect(await described("Feita com <3, 2 * 3 * 4 e a_b_c", "")).toBe("Coleção: Pequenos Rituais.\nDescanso.\nFeita com <3, 2 * 3 * 4 e a_b_c");
    const fits = "a".repeat(1000 - "Coleção: Pequenos Rituais.\nDescanso.\n".length);
    expect(await described(fits, "")).toBe(`Coleção: Pequenos Rituais.\nDescanso.\n${fits}`);
    const cut = await described("lavanda, ".repeat(160).trim());
    expect(cut).toMatch(/lavanda…$/);
    expect(cut.length).toBeGreaterThan(980);
    expect(cut.length).toBeLessThanOrEqual(1000);
    await shop.database.query("UPDATE product_sizes SET burn_hours = 40 WHERE id = $1", [shop.sizeId]);
    expect(await described("Um.")).toBe("Aroma: Lavanda Francesa.\nColeção: Pequenos Rituais.\nTempo de queima: cerca de 40 horas.\nDescanso.\nUm.");
    await shop.database.query("UPDATE product_sizes SET burn_hours = NULL WHERE id = $1", [shop.sizeId]);
    await described("");
  });

  it("links each size to its page, and gives no link while the site has no page of the candle", async () => {
    const { shop, read } = await connected();
    const links = async () => {
      const { products } = (await (await read("/products")).json()) as { products: { name: string; productUrl: string | null }[] };
      return products.filter(({ name }) => name === "Calma").map(({ productUrl }) => productUrl);
    };
    const page = "https://loja.test/velas/calma";
    expect(await links()).toEqual([`${page}?tamanho=100-g`, `${page}?tamanho=170-g`]);
    const { rows } = await shop.database.query<{ id: string; photo: string }>(
      "SELECT id, photo_id AS photo FROM product_sizes WHERE product_id = (SELECT product_id FROM product_sizes WHERE id = $1)",
      [shop.sizeId],
    );
    await shop.database.query("UPDATE product_sizes SET photo_id = NULL WHERE id = $1", [shop.sizeId]);
    expect(await links()).toEqual([`${page}?tamanho=100-g`, page]);
    await shop.database.query("UPDATE product_sizes SET photo_id = NULL WHERE id = ANY($1::uuid[])", [rows.map(({ id }) => id)]);
    expect(await links()).toEqual([null, null]);
    const { products } = await readCatalog(shop.database, shop.store);
    expect(products.some(({ slug }) => slug === "calma")).toBe(false);
    for (const { id, photo } of rows) await shop.database.query("UPDATE product_sizes SET photo_id = $1 WHERE id = $2", [photo, id]);
  });

  it("gives the photo of the size, then the first of the candle, then none", async () => {
    const { shop, read } = await connected();
    const imageUrl = async () => {
      const { products } = (await (await read("/products")).json()) as { products: { variantId: string; imageUrl: string | null }[] };
      expect(products.every((product) => "imageUrl" in product && "description" in product)).toBe(true);
      return products.find(({ variantId }) => variantId === shop.sizeId)?.imageUrl;
    };
    const { rows } = await shop.database.query<{ id: string }>(
      "INSERT INTO photos (data, width, height) VALUES ('a', 1, 1), ('b', 1, 1), ('c', 1, 1) RETURNING id",
    );
    const [own, first, second] = rows.map(({ id }) => id);
    const before = await shop.database.query<{ id: string }>("SELECT photo_id AS id FROM product_sizes WHERE id = $1", [shop.sizeId]);
    await shop.database.query(
      `INSERT INTO product_photos (product_id, position, photo_id, alt)
       SELECT products.id, extra.position, extra.photo::uuid, 'x' FROM products, (VALUES (2, $1), (1, $2)) AS extra (position, photo) WHERE slug = 'calma'`,
      [second, first],
    );
    await shop.database.query("UPDATE product_sizes SET photo_id = $1 WHERE id = $2", [own, shop.sizeId]);
    expect(await imageUrl()).toBe(`https://loja.test/api/photos/${own}`);
    await shop.database.query("UPDATE product_sizes SET photo_id = NULL WHERE id = $1", [shop.sizeId]);
    expect(await imageUrl()).toBe(`https://loja.test/api/photos/${first}`);
    await shop.database.query("DELETE FROM product_photos");
    expect(await imageUrl()).toBeNull();
    // The other tests of this file sell the same candle.
    await shop.database.query("UPDATE product_sizes SET photo_id = $1 WHERE id = $2", [before.rows[0]?.id, shop.sizeId]);
  });
});

it("forgets old messages and old changes, and never the last change of an order", async () => {
  const { shop, read } = await connected();
  await shop.paidOrder();
  await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
  expect(await shop.count("order_changes")).toBeGreaterThan(1);
  await shop.database.query("UPDATE order_changes SET at = now() - interval '31 days'");
  await shop.database.query("UPDATE integration_messages SET at = now() - interval '31 days'");
  await forgetMessages(shop.store);
  expect(await shop.count("order_changes")).toBe(1);
  expect(await shop.count("integration_messages")).toBe(0);
  expect(await (await read("/orders")).json()).toMatchObject({ orders: [{ status: "paid" }] });
});

it("reads superbaileys again even when the sending took all of its minute", async () => {
  const { shop, crm } = await connected();
  await shop.order();
  await shop.order({ email: "outra@example.com" });
  crm.pages = { "": { changes: [], next: "A" }, A: { changes: [], next: "A" } };
  vi.useFakeTimers({ toFake: ["Date"] });
  crm.answer = () => {
    vi.setSystemTime(Date.now() + 61_000);
    return 200;
  };
  const orders = () => crm.received.filter(({ type }) => type === "order.changed");
  const integration = { ...shop.integration, send: { url: crm.url, key: secretKey(sendSecret) as Buffer }, feed: { url: crm.feedUrl, key: feedKey } };
  try {
    await work(shop.store, integration);
    expect(orders()).toHaveLength(1);
    expect(crm.asked).toHaveLength(1);
    // Only every 10 minutes, however many rounds there are.
    await work(shop.store, integration);
    expect(orders()).toHaveLength(2);
    expect(crm.asked).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

it("applies by itself what waited for a payment", async () => {
  const { shop } = await connected();
  const { sale } = await shop.taken(shop.event("sale.won", shop.won()));
  const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
  await shop.saleCall(sale.link, "/order", form);
  await shop.event("sale.won", shop.won({ version: 4, discountCents: 100 }));
  await settleSales(shop.store);
  const version = async () => (await shop.database.query<{ version: number }>("SELECT version::integer FROM won_sales")).rows;
  expect(await version()).toEqual([{ version: 3 }]);
  await shop.database.query("UPDATE orders SET status = 'expired'");
  await settleSales(shop.store);
  expect(await version()).toEqual([{ version: 4 }]);
});
