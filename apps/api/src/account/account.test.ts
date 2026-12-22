import type { AccountOrders } from "@romantize/core";
import { beforeEach, describe, expect, test } from "vitest";
import { createApi } from "../app.ts";
import { inviteStaff } from "../staff/invites.ts";
import { Browser, site } from "../staff/staff.testing.ts";
import { refusal } from "../store/store.testing.ts";
import { createTestAccounts, password } from "./account.testing.ts";

let shop: Awaited<ReturnType<typeof createTestAccounts>>;
beforeEach(async () => {
  shop = await createTestAccounts();
});

const visitor = () => new Browser(shop.api);
const signIn = (browser: Browser, email = "ana@example.com", typed = password) =>
  browser.post("/account/sign-in", { email, password: typed });

describe("an account", () => {
  test("is made with a password that is only stored as a hash, and opens at once", async () => {
    const browser = await shop.join(" Ana@Example.com ");
    expect(await (await browser.get("/account")).json()).toMatchObject({
      name: "Ana Souza",
      email: "ana@example.com",
      confirmed: false,
      test: true,
    });
    const { rows } = await shop.database.query("SELECT * FROM customer_logins");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(password);
    expect(await (await visitor().get("/account")).json()).toBeNull();
  });

  test("exists once for an email, however it is written", async () => {
    await shop.join("ana@example.com");
    const again = await visitor().post("/account/sign-up", { name: "Bia", email: "ANA@example.com", password });
    expect(await refusal(again)).toEqual([409, "email_taken"]);
    expect((await signIn(visitor())).status).toBe(200);
  });

  test("names each field that is wrong, and refuses an email that could never sign in", async () => {
    const send = async (body: object) => refusal(await visitor().post("/account/sign-up", body));
    expect(await send({ name: " ", password: "1234567" })).toEqual([
      400,
      "invalid",
      { name: "required", email: "required", password: "invalid" },
    ]);
    for (const email of ["joão@gmail.com", "maria.@gmail.com", "a..b@gmail.com", "ana@gmail,.com", "ana"]) {
      expect(await send({ name: "Ana", email, password })).toEqual([400, "invalid", { email: "invalid" }]);
    }
    expect(await send({ name: "Ana", email: "ana@example.com", password: "a".repeat(129) })).toEqual([
      400,
      "invalid",
      { password: "too_long" },
    ]);
    expect(await shop.count("customers")).toBe(0);
  });

  test.each(["maria.silva+loja@gmail.com", "a@b.com.br", "o'neil_1@sub-dominio.example.org"])(
    "takes the email %s, and signs in with it",
    async (email) => {
      await shop.join(email);
      expect((await signIn(visitor(), email)).status).toBe(200);
    },
  );

  test("opens with the right password, says the same of any wrong pair, and closes on the server", async () => {
    const browser = await shop.join("ana@example.com");
    const wrong = await refusal(await signIn(visitor(), "ana@example.com", "outra senha"));
    expect(wrong).toEqual([401, "wrong_login"]);
    expect(await refusal(await signIn(visitor(), "ninguem@example.com"))).toEqual(wrong);
    expect(await refusal(await signIn(visitor(), "nada"))).toEqual(wrong);

    const stolen = new Browser(shop.api);
    for (const [name, value] of browser.cookies) stolen.cookies.set(name, value);
    expect((await stolen.get("/account/orders")).status).toBe(200);
    await browser.post("/account/sign-out");
    expect(await refusal(await browser.get("/account/orders"))).toEqual([401, "signed_out"]);
    expect(await refusal(await stolen.get("/account/orders"))).toEqual([401, "signed_out"]);
  });

  test("stays open 30 days after the last visit, and the browser is told", async () => {
    const browser = await shop.join("ana@example.com");
    await shop.database.query(`UPDATE customer_sessions SET "expiresAt" = now() + interval '3 days'`);
    const response = await browser.get("/account");
    expect(response.headers.getSetCookie().join()).toContain("Max-Age=2592000");
    const { rows } = await shop.database.query<{ late: boolean }>(
      `SELECT "expiresAt" > now() + interval '29 days' AS late FROM customer_sessions`,
    );
    expect(rows).toEqual([{ late: true }]);
  });

  test("never opens the panel, nor the panel an account, even with the same email", async () => {
    const browser = await shop.join("ana@example.com");
    expect(await refusal(await browser.get("/admin/me"))).toEqual([401, "signed_out"]);
    const token = (await inviteStaff(shop.database, site, "ana@example.com")).split("#")[1];
    const staff = visitor();
    await staff.post("/staff-invite", { token, name: "Ana", password: "senha do painel" });
    await staff.post("/auth/sign-in/email", { email: "ana@example.com", password: "senha do painel" });
    expect(staff.cookies.size).toBeGreaterThan(0);
    expect(await refusal(await staff.get("/account/orders"))).toEqual([401, "signed_out"]);
    expect((await signIn(visitor())).status).toBe(200);
    expect((await signIn(visitor(), "ana@example.com", "senha do painel")).status).toBe(401);
    // The cookie of one, under the name of the other's.
    const forged = visitor();
    for (const [name, value] of browser.cookies) forged.cookies.set(name.replace("romantize-account", "better-auth"), value);
    expect(await refusal(await forged.get("/admin/me"))).toEqual([401, "signed_out"]);
  });

  test("answers only at the site's address, and to its own pages", async () => {
    const send = async (headers: Record<string, string>) =>
      refusal(await visitor().send("POST", "/account/sign-in", { email: "a@b.com", password }, headers));
    expect(await send({ host: "other.test" })).toEqual([421, "wrong_address"]);
    expect(await send({ "x-forwarded-proto": "http" })).toEqual([421, "wrong_address"]);
    expect(await send({ origin: "https://evil.test" })).toEqual([403, "wrong_origin"]);
    const cookies = (await visitor().post("/account/sign-up", { name: "Ana", email: "ana@example.com", password })).headers;
    expect(cookies.getSetCookie()).not.toHaveLength(0);
    for (const cookie of cookies.getSetCookie()) expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  });

  test("limits passwords and new accounts of one address", { timeout: 20_000 }, async () => {
    const guesses: number[] = [];
    for (let i = 0; i < 21; i++) guesses.push((await signIn(visitor())).status);
    expect(guesses.slice(0, 20).every((status) => status === 401)).toBe(true);
    expect(guesses[20]).toBe(429);
    const made: number[] = [];
    for (let i = 0; i < 11; i++) {
      const body = { name: "Ana", email: `ana${i}@example.com`, password };
      made.push((await visitor().post("/account/sign-up", body)).status);
    }
    expect(made.slice(0, 10).every((status) => status === 201)).toBe(true);
    expect(made[10]).toBe(429);
  });

  test("is off without its settings, and buying goes on", async () => {
    const off = new Browser(createApi(shop.database, { store: shop.store }));
    expect(await refusal(await off.get("/account"))).toEqual([503, "accounts_off"]);
    expect(await refusal(await off.post("/account/sign-in"))).toEqual([503, "accounts_off"]);
    expect((await off.post("/orders", shop.form())).status).toBe(201);
    const accounts = async (browser: Browser) =>
      ((await (await browser.get("/catalog")).json()) as { store: { accounts: boolean } }).store.accounts;
    expect([await accounts(off), await accounts(visitor())]).toEqual([false, true]);
  });
});

describe("the orders of an account", () => {
  test("are the ones it asked to keep, and another customer never sees them", async () => {
    const ana = await shop.join("ana@example.com");
    const bia = await shop.join("bia@example.com");
    const kept = await shop.buy(ana, { account: true });
    // Signed in, and bought without the account.
    await shop.buy(ana);
    await shop.buy(bia, { account: true, email: "bia@example.com" });
    expect(await shop.listed(ana)).toEqual([kept]);
    const { orders, more } = (await (await ana.get("/account/orders")).json()) as AccountOrders;
    expect(more).toBe(false);
    expect(orders[0]).toMatchObject({
      status: "awaiting_payment",
      totalCents: 8390,
      items: [{ name: "Calma", size: "170 g", quantity: 1 }],
    });
    const opened = await visitor().send("GET", `/orders/${kept}`, undefined, { "x-order-key": orders[0]?.key ?? "" });
    expect(opened.status).toBe(200);
  });

  test("say which one waits for the team to cancel it", async () => {
    const ana = await shop.join("ana@example.com");
    await shop.buy(ana, { account: true });
    const first = async () => ((await (await ana.get("/account/orders")).json()) as AccountOrders).orders[0];
    expect((await first())?.gaveUp).toBe(false);
    await shop.database.query("UPDATE orders SET status = 'paid', paid_at = now(), withdrawal_asked_at = now()");
    expect((await first())?.gaveUp).toBe(true);
    await shop.database.query("UPDATE orders SET status = 'canceled', canceled_at = now()");
    expect((await first())?.gaveUp).toBe(false);
  });

  test("come 20 at a time, the newest first", async () => {
    const ana = await shop.join("ana@example.com");
    await shop.buy(ana, { account: true });
    await shop.database.query(
      `INSERT INTO orders (access_key, request_key, request_hash, test, name, email, whatsapp, cpf, cep, street, street_number,
         complement, district, city, state, items_cents, shipping_cents, total_cents, shipping_service, shipping_name,
         shipping_days, expires_at, customer_id)
       SELECT 'k' || n, gen_random_uuid(), '', test, name, email, whatsapp, cpf, cep, street, street_number, complement, district,
         city, state, items_cents, shipping_cents, total_cents, shipping_service, shipping_name, shipping_days, expires_at,
         customer_id FROM orders, generate_series(1, 20) AS n`,
    );
    await shop.database.query(
      "INSERT INTO order_items SELECT o.id, i.size_id, i.product_name, i.size_label, 1, 1 FROM orders o, order_items i WHERE o.id <> i.order_id",
    );
    const page = async (query = "") => (await (await ana.get(`/account/orders${query}`)).json()) as AccountOrders;
    const first = await page();
    expect(first.orders.map(({ number }) => number)).toEqual(Array.from({ length: 20 }, (_, i) => 1021 - i));
    expect(first.more).toBe(true);
    const second = await page("?before=1002");
    expect([second.orders.map(({ number }) => number), second.more]).toEqual([[1001], false]);
  });

  test("an order for an account that is not signed in, or has another email, is not made", async () => {
    const ana = await shop.join("ana@example.com");
    const send = async (browser: Browser, changes = {}, headers = {}) =>
      refusal(await browser.send("POST", "/orders", shop.form({ account: true, ...changes }), headers));
    expect(await send(visitor())).toEqual([409, "signed_out"]);
    expect(await send(ana, { email: "bia@example.com" })).toEqual([409, "signed_out"]);
    expect(await send(ana, {}, { origin: "https://evil.test" })).toEqual([409, "signed_out"]);
    expect(await shop.count("orders")).toBe(0);
  });

  test("trying again after a lost answer gives the same order, with or without the account", async () => {
    const ana = await shop.join("ana@example.com");
    const form = shop.form({ account: true });
    const first = await (await ana.post("/orders", form)).json();
    await ana.post("/account/sign-out");
    expect(await (await ana.post("/orders", form)).json()).toEqual(first);
    expect(await (await ana.post("/orders", { ...form, account: false })).json()).toEqual(first);
    expect(await shop.count("orders")).toBe(1);
    await signIn(ana);
    expect(await shop.listed(ana)).toHaveLength(1);
  });
});
