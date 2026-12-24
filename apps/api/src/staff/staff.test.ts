import { describe, expect, test, vi } from "vitest";
import { createApi } from "../app.ts";
import { totp } from "../totp.testing.ts";
import { readPanelSettings } from "./auth.ts";
import { changeStaffEmail, removeStaff } from "./invites.ts";
import { Browser, createTestPanel, errorOf, password } from "./staff.testing.ts";

const { database, api, invite, join } = await createTestPanel();
const member = await join("ana@example.com");
const signIn = (browser: Browser, email = "ana@example.com") =>
  browser.post("/auth/sign-in/email", { email, password });

describe("another email", () => {
  const idOf = async (email: string) =>
    (await database.query<{ id: string }>(`SELECT "id" FROM "user" WHERE "email" = $1`, [email])).rows[0]?.id;

  test("keeps the id, the password, the second step and the session", async () => {
    const { browser, key } = await join("iris@example.com", "Iris");
    const id = await idOf("iris@example.com");
    expect(await changeStaffEmail(database, " Iris@example.com", "Iris.Nova@example.com ")).toBe(true);
    expect(await idOf("iris.nova@example.com")).toBe(id);
    expect(await idOf("iris@example.com")).toBeUndefined();
    expect(await (await browser.get("/admin/me")).json()).toMatchObject({ email: "iris.nova@example.com" });

    const again = new Browser(api);
    expect((await signIn(again, "iris@example.com")).status).toBe(401);
    await signIn(again, "iris.nova@example.com");
    await again.post("/auth/two-factor/verify-totp", { code: totp(key) });
    expect((await again.get("/admin/me")).status).toBe(200);
  });

  test("ends the open links of both emails", async () => {
    await join("joca@example.com");
    const links = [await invite("joca@example.com"), await invite("joca.novo@example.com")];
    await changeStaffEmail(database, "joca@example.com", "joca.novo@example.com");
    for (const token of links) {
      expect(await errorOf(await new Browser(api).post("/staff-invite", { token, name: "X", password }))).toBe("410 invite_expired");
    }
  });

  test("someone who left comes back with another email and the same id", async () => {
    await join("lia@example.com");
    const id = await idOf("lia@example.com");
    await removeStaff(database, "lia@example.com");
    await changeStaffEmail(database, "lia@example.com", "lia.nova@example.com");
    expect((await signIn(new Browser(api), "lia.nova@example.com")).status).toBe(401);
    await join("lia.nova@example.com", "Lia");
    expect(await idOf("lia.nova@example.com")).toBe(id);
  });

  test("changes nothing for an email that is taken, wrong, the same or of nobody", async () => {
    await join("mel@example.com");
    const link = await invite("mel@example.com");
    await expect(changeStaffEmail(database, "mel@example.com", "Ana@example.com")).rejects.toThrow("already has an account");
    await expect(changeStaffEmail(database, "mel@example.com", "mel")).rejects.toThrow("not an email");
    await expect(changeStaffEmail(database, "mel@example.com", "MEL@example.com")).rejects.toThrow("the same");
    expect(await changeStaffEmail(database, "nobody@example.com", "other@example.com")).toBe(false);
    expect(await idOf("mel@example.com")).toBeDefined();
    expect((await new Browser(api).post("/staff-invite", { token: link, name: "Mel", password })).status).toBe(200);
  });
});

describe("invitation", () => {
  test("works once, and only its hash is stored", async () => {
    const token = await invite("bia@example.com");
    const { rows } = await database.query("SELECT * FROM staff_invites WHERE email = 'bia@example.com'");
    expect(JSON.stringify(rows)).not.toContain(token);
    const accept = () => new Browser(api).post("/staff-invite", { token, name: "Bia", password });
    expect(await (await accept()).json()).toEqual({ email: "bia@example.com" });
    expect(await errorOf(await accept())).toBe("410 invite_expired");
  });

  test("a new link cancels the earlier one; an expired or invented one is refused", async () => {
    const accept = (token: string) => new Browser(api).post("/staff-invite", { token, name: "Caio", password });
    const first = await invite("caio@example.com");
    const second = await invite("Caio@Example.com ");
    expect(await errorOf(await accept(first))).toBe("410 invite_expired");
    await database.query("UPDATE staff_invites SET expires_at = now() WHERE email = 'caio@example.com'");
    expect(await errorOf(await accept(second))).toBe("410 invite_expired");
    expect(await errorOf(await accept("invented"))).toBe("410 invite_expired");
  });

  test("asks for a name and 8 characters of password, and keeps the link when they are missing", async () => {
    const token = await invite("duda@example.com");
    const browser = new Browser(api);
    const short = await browser.post("/staff-invite", { token, name: " ", password: "1234567" });
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({
      error: { code: "invalid", fields: { name: "invalid", password: "invalid" } },
    });
    expect((await browser.post("/staff-invite", { token, name: "Duda", password: "12345678" })).status).toBe(200);
  });

  test("an invited member again: new password, new second step, every session ended", async () => {
    const { browser, key } = await join("eva@example.com");
    expect((await browser.get("/admin/me")).status).toBe(200);
    const token = await invite("eva@example.com");
    expect((await browser.get("/admin/me")).status).toBe(200);
    await new Browser(api).post("/staff-invite", { token, name: "Eva", password: "outra senha longa" });
    expect(await errorOf(await browser.get("/admin/me"))).toBe("401 signed_out");
    expect((await signIn(new Browser(api), "eva@example.com")).status).toBe(401);
    const again = new Browser(api);
    await again.post("/auth/sign-in/email", { email: "eva@example.com", password: "outra senha longa" });
    expect(await errorOf(await again.get("/admin/me"))).toBe("403 second_step_setup_required");
    expect((await again.post("/auth/two-factor/verify-totp", { code: totp(key) })).status).not.toBe(200);
  });
});

describe("the panel", () => {
  test("opens after the password and the code", async () => {
    expect(await (await member.browser.get("/admin/me")).json()).toEqual({
      name: "Ana",
      email: "ana@example.com",
    });
    const browser = new Browser(api);
    expect(await (await signIn(browser)).json()).toMatchObject({ twoFactorRedirect: true });
    expect(await errorOf(await browser.get("/admin/me"))).toBe("401 signed_out");
    expect((await browser.post("/auth/two-factor/verify-totp", { code: "000000" })).status).toBe(401);
    await browser.post("/auth/two-factor/verify-totp", { code: totp(member.key) });
    expect((await browser.get("/admin/me")).status).toBe(200);
    await browser.post("/auth/sign-out");
    expect(await errorOf(await browser.get("/admin/me"))).toBe("401 signed_out");
  });

  test("a recovery code works once", async () => {
    const [code] = member.backupCodes;
    const first = new Browser(api);
    await signIn(first);
    await first.post("/auth/two-factor/verify-backup-code", { code });
    expect((await first.get("/admin/me")).status).toBe(200);
    const second = new Browser(api);
    await signIn(second);
    expect((await second.post("/auth/two-factor/verify-backup-code", { code })).status).toBe(401);
  });

  test("a session opened by the password alone never enters, even after the second step exists", async () => {
    const token = await invite("fabi@example.com");
    const phone = new Browser(api);
    await phone.post("/staff-invite", { token, name: "Fabi", password });
    await signIn(phone, "fabi@example.com");
    const old = new Browser(api);
    await signIn(old, "fabi@example.com");
    expect(await errorOf(await old.get("/admin/me"))).toBe("403 second_step_setup_required");

    const setup = (await (await phone.post("/auth/two-factor/enable", { password })).json()) as { totpURI: string };
    const key = new URL(setup.totpURI).searchParams.get("secret") ?? "";
    // Kept as if ending it had failed, to see that the mark alone also holds.
    const kept = await database.query<{ id: string }>(`SELECT * FROM "session" WHERE "secondStep" IS NOT TRUE`);
    await phone.post("/auth/two-factor/verify-totp", { code: totp(key) });
    expect((await phone.get("/admin/me")).status).toBe(200);
    expect(await errorOf(await old.get("/admin/me"))).toBe("401 signed_out");

    for (const row of kept.rows as Record<string, unknown>[]) {
      const columns = Object.keys(row);
      await database.query(
        `INSERT INTO "session" (${columns.map((name) => `"${name}"`)}) VALUES (${columns.map((_, i) => `$${i + 1}`)})
         ON CONFLICT DO NOTHING`,
        Object.values(row),
      );
    }
    expect(await errorOf(await old.get("/admin/me"))).toBe("403 second_step_required");
    expect(await errorOf(await old.post("/auth/two-factor/verify-totp", { code: totp(key) }))).toBe(
      "403 second_step_required",
    );
    expect(await errorOf(await old.get("/admin/me"))).toBe("403 second_step_required");
  });

  test("a device is never trusted to skip the code", async () => {
    const browser = new Browser(api);
    await signIn(browser);
    await browser.post("/auth/two-factor/verify-totp", { code: totp(member.key), trustDevice: true });
    expect((await browser.get("/admin/me")).status).toBe(200);
    await browser.post("/auth/sign-out");
    expect(await (await signIn(browser)).json()).toMatchObject({ twoFactorRedirect: true });
  });

  test("closes at once to a removed member and to someone who is not staff", async () => {
    const { browser } = await join("gil@example.com");
    expect(await removeStaff(database, "Gil@example.com")).toBe(true);
    expect(await errorOf(await browser.get("/admin/me"))).toBe("401 signed_out");
    expect((await signIn(new Browser(api), "gil@example.com")).status).toBe(401);
    expect(await removeStaff(database, "gil@example.com")).toBe(false);

    const customer = await join("hugo@example.com");
    await database.query(`UPDATE "user" SET "role" = 'customer' WHERE "email" = 'hugo@example.com'`);
    expect(await errorOf(await customer.browser.get("/admin/me"))).toBe("403 not_staff");
  });

  test("refuses another address, plain http and another origin", async () => {
    const send = (headers: Record<string, string>, path = "/auth/sign-in/email") =>
      new Browser(api).send("POST", path, { email: "ana@example.com", password }, headers);
    expect(await errorOf(await send({ host: "other.test" }))).toBe("421 wrong_address");
    expect(await errorOf(await send({ "x-forwarded-proto": "http" }))).toBe("421 wrong_address");
    expect(await errorOf(await send({ origin: "https://evil.test" }))).toBe("403 wrong_origin");
    expect(await errorOf(await send({ origin: "https://evil.test" }, "/admin/anything"))).toBe("403 wrong_origin");
    expect(await errorOf(await send({ host: "other.test" }, "/staff-invite"))).toBe("421 wrong_address");
  });

  test("nobody signs up, and no other login path exists", async () => {
    const browser = new Browser(api);
    const body = { name: "X", email: "x@example.com", password };
    for (const path of ["/auth/sign-up/email", "/auth/two-factor/disable", "/auth/change-password"]) {
      expect(await errorOf(await browser.post(path, body))).toBe("501 not_implemented");
    }
  });

  test("cookies are only sent over https, and never to scripts", async () => {
    const browser = new Browser(api);
    const cookies = (await signIn(browser)).headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) expect(cookie).toMatch(/HttpOnly.*Secure|Secure.*HttpOnly/);
  });
});

test("too many passwords from one address have to wait", async () => {
  const limited = await createTestPanel(true);
  const statuses: number[] = [];
  const browser = new Browser(limited.api);
  for (let i = 0; i < 4; i++) {
    const body = { email: "ana@example.com", password: "errada demais" };
    statuses.push((await browser.send("POST", "/auth/sign-in/email", body, { "x-forwarded-for": "203.0.113.9" })).status);
  }
  expect(statuses).toEqual([401, 401, 401, 429]);
});

test("without its settings only the panel is off", async () => {
  const off = createApi(database);
  for (const [method, path] of [["GET", "/api/admin/me"], ["POST", "/api/auth/sign-in/email"], ["POST", "/api/staff-invite"]]) {
    expect(await errorOf(await off.request(path as string, { method }))).toBe("503 panel_not_configured");
  }
  expect((await off.request("/api/catalog")).status).toBe(200);
});

test("the settings need an https address and a long secret", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const AUTH_SECRET = "s".repeat(32);
  const read = (SITE_URL?: string, secret: string | undefined = AUTH_SECRET) =>
    readPanelSettings({ SITE_URL, AUTH_SECRET: secret } as unknown as NodeJS.ProcessEnv)?.siteUrl;
  expect(read("https://beta.romantize.com/")).toBe("https://beta.romantize.com");
  expect(read("http://localhost:5173")).toBe("http://localhost:5173");
  expect(read("http://beta.romantize.com")).toBeUndefined();
  expect(read("beta.romantize.com")).toBeUndefined();
  expect(read(undefined)).toBeUndefined();
  expect(read("https://beta.romantize.com", "short")).toBeUndefined();
  expect(readPanelSettings({ SITE_URL: "https://a.test" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  expect(JSON.stringify(warn.mock.calls)).not.toContain("short\"");
  warn.mockRestore();
});
