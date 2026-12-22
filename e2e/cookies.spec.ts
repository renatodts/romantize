import type { BrowserContext, Page } from "@playwright/test";
import { expect, readingUrl, test } from "./test";

test.use({ cookies: null });

/** Stands in for the Google tag: it says that it runs, and keeps writing its cookie. */
async function fakeTag(context: BrowserContext) {
  const asked: string[] = [];
  await context.route(/googletagmanager\.com/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({
      contentType: "text/javascript",
      body: `window.tagRuns = dataLayer.length;
        const mark = () => { document.cookie = "_ga_X=1; path=/"; };
        mark(); setInterval(mark, 20); addEventListener("pagehide", mark);`,
    });
  });
  return asked;
}

const notice = (page: Page) => page.getByRole("region", { name: "Aviso de cookies" });
const runs = (page: Page) => page.evaluate(() => "tagRuns" in window);
const googleCookies = async (page: Page) =>
  (await page.context().cookies()).filter(({ name }) => name.startsWith("_g"));

test("the tag waits for the answer, and a refusal lasts", async ({ page, context }) => {
  const asked = await fakeTag(context);
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  await notice(page).getByRole("button", { name: "Recusar" }).click();
  await expect(notice(page)).toBeHidden();
  await page.goto("/velas", { waitUntil: "networkidle" });
  await expect(notice(page)).toBeHidden();
  expect(asked).toEqual([]);
});

test("accepting loads the tag at once and on the next pages", async ({ page, context }) => {
  const asked = await fakeTag(context);
  await page.goto("/velas");
  await notice(page).getByRole("button", { name: "Aceitar" }).click();
  await expect.poll(() => runs(page)).toBe(true);
  await expect(notice(page)).toBeHidden();
  await page.goto("/ajuda");
  await expect.poll(() => runs(page)).toBe(true);
  expect(asked).toEqual(Array(2).fill("https://www.googletagmanager.com/gtm.js?id=GTM-5RGXKTBG"));
});

test("refusing after accepting stops the tag everywhere and erases its cookies", async ({ page, context }) => {
  await fakeTag(context);
  const other = await context.newPage();
  await other.goto("/velas");
  await notice(other).getByRole("button", { name: "Aceitar" }).click();
  await page.goto("/");
  await expect.poll(() => runs(page)).toBe(true);
  await page.goto("/privacidade");
  await expect(page.getByText("Você aceitou a medição de visitas.")).toBeVisible();
  await expect.poll(async () => (await googleCookies(page)).length).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Recusar" }).click();
  await expect(page.getByText("Você recusou a medição de visitas.")).toBeVisible();
  await expect.poll(() => runs(page)).toBe(false);
  await expect.poll(() => runs(other)).toBe(false);
  await page.goBack();
  await expect.poll(() => runs(page)).toBe(false);
  // The other page may have written its cookie on the way out. The next one erases it.
  await page.goto("/ajuda");
  await expect.poll(() => googleCookies(page)).toEqual([]);
});

test("without storage nothing is asked and nothing is measured", async ({ page, context }) => {
  const asked = await fakeTag(context);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("refused");
      },
    });
  });
  await page.goto("/privacidade", { waitUntil: "networkidle" });
  await expect(page.getByText("A medição está desligada")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("a reading loads the tag as before, without a question, unless the visitor refused", async ({ page, context }) => {
  const asked = await fakeTag(context);
  await page.goto(readingUrl("belem"));
  await expect.poll(() => runs(page)).toBe(true);
  await expect(notice(page)).toHaveCount(0);
  await page.goto("/privacidade");
  await page.getByRole("main").getByRole("button", { name: "Recusar" }).click();
  asked.length = 0;
  await page.goto(readingUrl("belem"), { waitUntil: "networkidle" });
  expect(asked).toEqual([]);
});

test("the notice covers no order button, on a phone and on a computer", async ({ page, context }) => {
  await fakeTag(context);
  for (const viewport of [
    { width: 320, height: 640 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(notice(page)).toBeVisible();
    const top = async () => (await notice(page).boundingBox())?.y ?? 0;
    const bottom = async (selector: string) => {
      const box = await page.locator(selector).boundingBox();
      return box ? box.y + box.height : Number.NaN;
    };
    expect(await bottom(".whatsapp-corner")).toBeLessThanOrEqual(await top());
    expect(await bottom(".photo-index a:last-child")).toBeLessThanOrEqual(await top());
    await page.goto("/velas/calma");
    await expect(notice(page)).toBeVisible();
    // Letters may give the notice a height that is not a whole number, and it still covers nothing.
    await page.addStyleTag({ content: ".cookie-notice { height: 91.2px }" });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const order = viewport.width < 768 ? ".order-bar" : ".whatsapp-corner";
    await expect(page.locator(order)).toBeVisible();
    expect(await bottom(order)).toBeLessThanOrEqual(await top());
    await expect.poll(() => bottom(".site-footer a >> nth=-1")).toBeLessThanOrEqual(await top());
  }
});
