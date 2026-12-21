import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ServerBuild } from "react-router";
import { expect, test } from "vitest";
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
