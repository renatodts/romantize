import type { OrderAccess } from "@romantize/core";
import { beforeEach, describe, expect, test } from "vitest";
import { Browser } from "../staff/staff.testing.ts";
import { refusal } from "../store/store.testing.ts";
import { createTestAccounts, password } from "./account.testing.ts";

let shop: Awaited<ReturnType<typeof createTestAccounts>>;
let ana: Browser;
beforeEach(async () => {
  shop = await createTestAccounts();
  ana = await shop.join("ana@example.com");
});

const newPassword = "outra senha longa";
const wrong = [403, "wrong_password", { current: "invalid" }];
const signIn = async (typed: string) => {
  const browser = new Browser(shop.api);
  return [browser, (await browser.post("/account/sign-in", { email: "ana@example.com", password: typed })).status] as const;
};
const isIn = async (browser: Browser) => (await (await browser.get("/account")).json()) !== null;

describe("changing the password", () => {
  const change = (current: string, typed = newPassword) => ana.post("/account/password", { current, password: typed });

  test("ends every other session and link, and this one goes on", async () => {
    const [phone] = await signIn(password);
    await new Browser(shop.api).post("/account/recovery", { email: "ana@example.com" });
    expect((await change(password)).status).toBe(200);
    expect([await isIn(ana), await isIn(phone)]).toEqual([true, false]);
    expect([(await signIn(password))[1], (await signIn(newPassword))[1]]).toEqual([401, 200]);
    const { rows } = await shop.database.query("SELECT kind FROM customer_links");
    expect(rows).toEqual([{ kind: "confirm" }]);
  });

  test("changes nothing when the current one is wrong, or the new one is short", async () => {
    const [phone] = await signIn(password);
    expect(await refusal(await change("nao e esta"))).toEqual(wrong);
    expect(await refusal(await change("", "curta"))).toEqual([400, "invalid", { password: "invalid", current: "required" }]);
    expect([await isIn(ana), await isIn(phone)]).toEqual([true, true]);
    expect((await signIn(password))[1]).toBe(200);
    expect((await new Browser(shop.api).post("/account/password", { current: password, password: newPassword })).status).toBe(401);
  });
});

describe("erasing the account", () => {
  test("takes everything of it, and leaves the orders with their links", async () => {
    const bia = await shop.join("bia@example.com");
    const [phone] = await signIn(password);
    const response = await ana.post("/orders", shop.form({ account: true, remember: true }));
    const order = (await response.json()) as OrderAccess;
    const shown = await shop.show(order);
    expect((await ana.post("/account/delete", { current: password })).status).toBe(200);
    expect([await isIn(ana), await isIn(phone), await isIn(bia)]).toEqual([false, false, true]);
    expect([...ana.cookies.keys()]).toEqual([]);
    for (const table of ["customers", "customer_logins", "customer_sessions", "customer_links"]) {
      expect([table, await shop.count(table)]).toEqual([table, 1]);
    }
    expect(await shop.count("customer_addresses")).toBe(0);
    expect(await shop.show(order)).toEqual(shown);
    expect((await signIn(password))[1]).toBe(401);
  });

  test("needs the password, and a session", async () => {
    expect(await refusal(await ana.post("/account/delete", { current: "nao e esta" }))).toEqual(wrong);
    expect(await refusal(await ana.post("/account/delete"))).toEqual(wrong);
    expect((await new Browser(shop.api).post("/account/delete", { current: password })).status).toBe(401);
    expect(await isIn(ana)).toBe(true);
  });
});
