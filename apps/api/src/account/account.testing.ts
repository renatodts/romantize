import { createApi } from "../app.ts";
import { createAuth } from "../staff/auth.ts";
import { Browser, site } from "../staff/staff.testing.ts";
import { createTestStore } from "../store/store.testing.ts";
import { createAccounts } from "./auth.ts";

export const password = "uma senha longa";

/** A store where customers can have an account. The team's panel is at the same address. */
export async function createTestAccounts() {
  const shop = await createTestStore({ stock: 50 });
  const settings = { siteUrl: site, secret: "k3Jd9".repeat(8) };
  const store = { ...shop.store, siteUrl: site };
  const accounts = createAccounts(shop.pool as never, settings, store);
  const auth = createAuth(shop.pool as never, settings);
  const api = createApi(shop.database, { store, accounts, staff: { auth, siteUrl: site } });

  /** A browser where this email has just made an account. */
  async function join(email: string, name = "Ana Souza") {
    const browser = new Browser(api);
    const response = await browser.post("/account/sign-up", { name, email, password });
    if (response.status !== 201) throw new Error(await response.text());
    return browser;
  }
  /** What the checkout sends, from a browser. */
  async function buy(browser: Browser, changes: Record<string, unknown> = {}) {
    const response = await browser.post("/orders", shop.form(changes));
    if (response.status !== 201) throw new Error(await response.text());
    return ((await response.json()) as { number: number; key: string }).number;
  }
  const listed = async (browser: Browser) => {
    const response = await browser.get("/account/orders");
    return ((await response.json()) as { orders: { number: number }[] }).orders.map(({ number }) => number);
  };
  return { ...shop, api, accounts, join, buy, listed };
}
