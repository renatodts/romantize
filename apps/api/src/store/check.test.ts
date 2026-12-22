import { beforeEach, describe, expect, test, vi } from "vitest";
import { sendOrders } from "../integration/outbox.ts";
import { checkStore } from "./check.ts";
import { orderKinds } from "./opening.ts";
import { sendEmails } from "./outbox.ts";
import { createTestStore } from "./store.testing.ts";
import { countTestOrders, eraseTestOrders } from "./test-orders.ts";

const end = Buffer.from(JSON.stringify({ exp: 1_900_000_000 })).toString("base64url");
const secrets = {
  AUTH_SECRET: "auth-secret".repeat(4),
  MERCADO_PAGO_TOKEN: "APP_USR-token",
  MERCADO_PAGO_PUBLIC_KEY: "public-key",
  MERCADO_PAGO_WEBHOOK_SECRET: "hook-secret",
  MELHOR_ENVIO_TOKEN: `label.${end}.token`,
  RESEND_KEY: "resend-key",
};
const env = { ...secrets, STORE_MODE: "live", SITE_URL: "https://romantize.com", EMAIL_FROM: "Romantize <loja@romantize.com>" };

const me = "https://api.mercadopago.com/users/me";
const carrier = "https://melhorenvio.com.br/api/v2/me";
const domains = "https://api.resend.com/domains";
const site = "https://romantize.com/";
let answers: Record<string, Response | undefined> = {};
beforeEach(() => {
  answers = {
    [me]: Response.json({ id: 7, nickname: "ROMANTIZE", tags: ["normal"] }),
    [carrier]: Response.json({ firstname: "Loja" }),
    [domains]: Response.json({ data: [{ name: "romantize.com", status: "verified" }] }),
    [site]: new Response("ok"),
  };
  vi.stubGlobal("fetch", async (url: string) => {
    const answer = answers[url];
    if (!answer) throw new Error("no answer");
    return answer;
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

type Shop = Awaited<ReturnType<typeof createTestStore>>;
const check = async ({ database }: Shop, changes: NodeJS.ProcessEnv = {}) =>
  (await checkStore({ ...env, ...changes }, database)).map(({ state, text }) => `${state}: ${text}`).join("\n");

describe("checking the store", () => {
  test("says that nothing is missing, whose the account is and until when, and no secret", async () => {
    const shop = await createTestStore();
    const text = await check(shop);
    expect(text).not.toMatch(/^(missing|not checked)/m);
    expect(text).toContain("ready: Mercado Pago: the money goes to the account ROMANTIZE (7)");
    expect(text).toContain("ready: Melhor Envio gives access, until 2030-03-17");
    expect(text).toContain("ready: Resend: romantize.com is verified");
    expect(text).toContain("Credenciais de produção");
    for (const secret of Object.values(secrets)) expect(text).not.toContain(secret);
  });

  test("names each thing that is missing", async () => {
    const shop = await createTestStore();
    await shop.order();
    await shop.database.query("UPDATE store_settings SET cnpj = '', preparation_days = NULL");
    await shop.database.query("UPDATE product_sizes SET stock = 0");
    answers = {
      [me]: Response.json({ id: 7, nickname: "TESTUSER", tags: ["test_user"] }),
      [carrier]: Response.json({ message: "Unauthenticated." }, { status: 401 }),
      [domains]: Response.json({ data: [{ name: "romantize.com", status: "pending" }] }),
      [site]: new Response("ok", { headers: { "x-robots-tag": "noindex, nofollow" } }),
    };
    const text = await check(shop, { MERCADO_PAGO_WEBHOOK_SECRET: "", STORE_MODE: "" });
    const lacks = text.split("\n").filter((line) => line.startsWith("missing"));
    expect(lacks).toEqual([
      "missing: setting MERCADO_PAGO_WEBHOOK_SECRET",
      "missing: Mercado Pago: the token is of a test account, TESTUSER (7)",
      "missing: Melhor Envio refuses the token: Melhor Envio answered 401",
      "missing: Resend: romantize.com is not verified yet",
      "missing: panel, company: cnpj",
      "missing: panel, shipping: preparationDays",
      "missing: no size for sale",
      "missing: to erase: 1 test orders, 0 sales and 0 contacts (forget-test-orders.main.ts)",
      "missing: https://romantize.com hides from search engines: take SITE_ENV out of the site",
    ]);
    expect(text).toContain("STORE_MODE is not live");
  });

  test("tells what it could not find out from what is wrong", async () => {
    const shop = await createTestStore();
    answers = { [domains]: Response.json({ name: "restricted_api_key" }, { status: 401 }) };
    const text = await check(shop);
    expect(text).not.toMatch(/^missing/m);
    expect(text.match(/^not checked/gm)).toHaveLength(4);
  });
});

describe("forgetting the test orders", () => {
  const tables = ["orders", "order_items", "payments", "refunds", "shipments", "outbox_emails", "webhook_events", "simulated_ends", "order_changes", "won_sales", "contacts", "integration_messages"];
  const counts = async (shop: Shop) => Promise.all(tables.map((table) => shop.count(table)));

  test("erases all about them, and keeps every real one", async () => {
    const shop = await createTestStore({ stock: 20, test: false });
    const real = await shop.paidOrder();
    await shop.notice(shop.gateway.last.id);
    await shop.team(real.number, "preparing", { stage: "paid" });
    await shop.teamOrder(real.number, "cancel", { stage: "preparing" });
    const before = await counts(shop);
    const log = await shop.count("admin_log");
    expect(log).toBeGreaterThan(0);

    shop.store.test = true;
    const paid = await shop.paidOrder();
    await shop.notice(shop.gateway.last.id);
    await shop.team(paid.number, "preparing", { stage: "paid" });
    const canceled = await shop.paidOrder();
    await shop.teamOrder(canceled.number, "cancel", { stage: "paid" });
    await shop.order({ payment: "card" });
    await shop.database.query("INSERT INTO simulated_ends (gateway_id, state) VALUES ('x', 'canceled')");
    await shop.database.query(
      "INSERT INTO shipments (order_id, provider, status, service) SELECT id, 'simulated', 'ready', 'PAC' FROM orders WHERE number = $1",
      [paid.number],
    );
    await sendEmails(shop.store);
    await shop.event("contact.changed", { id: "ct_1", version: 1, name: "Ana" });
    const { sale } = await shop.taken(shop.event("sale.won", shop.won({ received: true, receivedCents: 6500 })));
    const { items, ...form } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 0 } });
    await shop.saleCall(sale.link, "/order", form);
    await shop.event("sale.won", shop.won({ id: "deal_89" }));
    const [waiting] = await shop.teamSales();
    await shop.teamSale(`${waiting?.id}/received`);
    await sendOrders(shop.store, { send: null }, Date.now() + 60_000);
    await shop.database.query("UPDATE integration_state SET feed_next = 'x'");
    const stock = await shop.database.query("SELECT id, stock FROM product_sizes ORDER BY id");

    expect(await countTestOrders(shop.database)).toEqual({ orders: 4, sales: 2, contacts: 1 });
    expect(await orderKinds(shop.database)).toEqual({ test: true, real: true });
    expect(await eraseTestOrders(shop.database)).toBe(4);
    expect(await orderKinds(shop.database)).toEqual({ test: false, real: true });
    expect(await counts(shop)).toEqual(before);
    expect(await shop.database.query("SELECT test FROM order_sends JOIN orders ON id = order_id")).toMatchObject({ rows: [{ test: false }] });
    expect((await shop.database.query("SELECT feed_next FROM integration_state")).rows).toEqual([{ feed_next: null }]);
    expect(await shop.count("admin_log")).toBe(log);
    expect((await shop.database.query("SELECT id, stock FROM product_sizes ORDER BY id")).rows).toEqual(stock.rows);
    expect(await eraseTestOrders(shop.database)).toBe(0);
  });

  test("erases nothing when a part of it fails", async () => {
    const shop = await createTestStore();
    await shop.paidOrder();
    const before = await counts(shop);
    await shop.database.query("CREATE TABLE holds (order_id uuid REFERENCES orders (id))");
    await shop.database.query("INSERT INTO holds SELECT id FROM orders");
    await expect(eraseTestOrders(shop.database)).rejects.toThrow();
    await shop.database.query("DROP TABLE holds");
    expect(await counts(shop)).toEqual(before);
  });
});
