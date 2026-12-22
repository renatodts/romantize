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
  expect(test.get("content-security-policy")).toBe("script-src 'self' 'unsafe-inline'");
  expect(test.get("x-version")).toBe("abc123");
});

test.each([undefined, {}, { SITE_ENV: "" }, { SITE_ENV: "production" }])(
  "the real site has no such limits: %j",
  async (env) => {
    const real = await headers(env);
    expect(real.get("x-robots-tag")).toBeNull();
    expect(real.get("content-security-policy")).toBeNull();
  },
);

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
