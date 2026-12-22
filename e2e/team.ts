import type { Browser } from "@playwright/test";
import { totp } from "../apps/api/src/totp.testing";
import { expect } from "./test";

export const teamSite = "http://localhost:4179";
/** Where the CRM sends the messages. */
export const crmSite = "http://localhost:4181";
/** Where the CRM makes and changes the sales too. */
export const salesSite = "http://localhost:4183";

/** A browser of someone of the team, inside the panel. */
export async function joinTeam(browser: Browser, email: string, site = teamSite) {
  const password = "uma senha longa";
  const context = await browser.newContext({
    baseURL: site,
    locale: "pt-BR",
    extraHTTPHeaders: { "x-forwarded-for": `team-${email}` },
  });
  await context.route(/googletagmanager\.com/, (route) => route.abort());
  await context.addInitScript(() => localStorage.setItem("romantize-cookies", "no"));
  const page = await context.newPage();
  const send = async (path: string, data: object) => {
    const response = await context.request.post(`/api${path}`, { data, headers: { origin: site } });
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const token = (await (await context.request.post(`/testing/invite/${email}`)).text()).split("#")[1];
  await send("/staff-invite", { token, name: "Bia", password });
  await send("/auth/sign-in/email", { email, password });
  const { totpURI } = await send("/auth/two-factor/enable", { password });
  await send("/auth/two-factor/verify-totp", { code: totp(new URL(totpURI).searchParams.get("secret") ?? "") });
  return page;
}
