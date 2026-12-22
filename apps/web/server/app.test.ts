import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ServerBuild } from "react-router";
import { describe, expect, test } from "vitest";
import { createSite } from "./app.ts";

const clientDir = mkdtempSync(join(tmpdir(), "site-"));
writeFileSync(join(clientDir, "index.html"), "home");

const headers = async (env?: Parameters<typeof createSite>[2]) =>
  (await createSite({} as ServerBuild, clientDir, env).request("/")).headers;

test("the test address is not indexed and allows no outside script", async () => {
  const test = await headers({ SITE_ENV: "test", VERSION: "abc123" });
  expect(test.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(test.get("content-security-policy")).toBe("script-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  expect(test.get("x-version")).toBe("abc123");
});

test.each([undefined, {}, { SITE_ENV: "" }, { SITE_ENV: "production" }])(
  "the real site can be found and measured, and not shown inside another: %j",
  async (env) => {
    const real = await headers(env);
    expect(real.get("x-robots-tag")).toBeNull();
    expect(real.get("content-security-policy")).toBe("frame-ancestors 'none'");
  },
);

test.each([
  ["/checkout", false],
  ["/Checkout/", false],
  ["/venda/12", false],
  ["/pedidos/12", true],
  ["/Pedidos/12", true],
])("the real site runs only its own scripts at %s, and Mercado Pago's on an order: %s", async (path, cards) => {
  const { headers } = await createSite({} as ServerBuild, clientDir).request(path);
  const policy = headers.get("content-security-policy") ?? "";
  expect(policy).toContain("script-src 'self' 'unsafe-inline'");
  expect(policy.includes("https://*.mercadopago.com")).toBe(cards);
  expect(policy).not.toContain("google");
  expect(policy).toContain("frame-ancestors 'none'");
});

test("browsers remember the encryption, only for this address and when it was used", async () => {
  const open = async (headers: Record<string, string>) =>
    (await createSite({} as ServerBuild, clientDir).request("/", { headers })).headers.get("strict-transport-security");
  expect(await open({ "x-forwarded-proto": "https" })).toBe("max-age=31536000");
  expect(await open({ "x-forwarded-proto": "http" })).toBeNull();
  expect(await open({})).toBeNull();
});

describe("the team panel and the accounts", () => {
  const build = {} as ServerBuild;
  mkdirSync(join(clientDir, "admin"));
  writeFileSync(join(clientDir, "admin", "index.html"), "panel");
  mkdirSync(join(clientDir, "conta"));
  writeFileSync(join(clientDir, "conta", "index.html"), "account");
  const open = (path: string, headers: Record<string, string>, env = { SITE_URL: "https://beta.romantize.com" }) =>
    createSite(build, clientDir, env).request(path, { headers });

  test("opens only at its own address, encrypted", async () => {
    expect((await open("/admin/", { host: "beta.romantize.com", "x-forwarded-proto": "https" })).status).toBe(200);
    for (const headers of [
      { host: "other.test" },
      { host: "beta.romantize.com", "x-forwarded-proto": "http" },
    ] as Record<string, string>[]) {
      const response = await open("/admin/convite?x=1", headers);
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("https://beta.romantize.com/admin/convite");
    }
    expect((await open("/", { host: "other.test" })).status).toBe(200);
  });

  test.each(["/Admin/entrar", "/ADMIN", "/%61dmin/entrar", "/conta", "/Conta/entrar", "/cont%61/criar"])("is protected however its address is written: %s", async (path) => {
    const elsewhere = await open(path, { host: "other.test" });
    expect(elsewhere.status).toBe(307);
    expect(elsewhere.headers.get("location")).toBe(`https://beta.romantize.com${path}`);
    expect(elsewhere.headers.get("cache-control")).toBe("no-store");
    expect(elsewhere.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  test.each([
    [{}, "/admin/"],
    [{ SITE_ENV: "test" }, "/admin/"],
    [{}, "/conta/"],
    [{ SITE_ENV: "test" }, "/conta/"],
  ])("is never cached, indexed or framed: %j %s", async (env, path) => {
    const site = createSite(build, clientDir, env);
    const { headers } = await site.request(path);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("content-security-policy")).toContain("script-src 'self'");
  });
});
