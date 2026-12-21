import type { Page, Request } from "@playwright/test";
import { expect, readings, readingUrl, test } from "./test";

const dialog = (page: Page) => page.getByRole("dialog", { name: "A sua vela chegou." });

/** Answers the contact route and collects what the page sent to it. */
async function captureContacts(page: Page, answer: "ok" | "error" | "hang" = "ok") {
  const sent: Request[] = [];
  await page.route("**/api/natal-contact", async (route) => {
    sent.push(route.request());
    if (answer === "ok") await route.fulfill({ json: { ok: true, stored: true } });
    if (answer === "error") await route.fulfill({ status: 500, json: { ok: false } });
  });
  return sent;
}

for (const { slug, name } of readings) {
  test(`${name}: sends the contact once and opens the reading`, async ({ page }) => {
    const sent = await captureContacts(page);
    await page.goto(readingUrl(slug));
    await dialog(page).getByLabel("Seu nome").fill(" Ana ");
    await dialog(page).getByLabel("E-mail").fill("ana@example.com");
    await dialog(page).getByLabel("WhatsApp").pressSequentially("48936182576");
    await expect(dialog(page).getByLabel("WhatsApp")).toHaveValue("(48) 93618-2576");
    await dialog(page).getByRole("button", { name: "Continuar" }).dblclick();
    await expect(dialog(page)).toBeHidden();
    expect(sent.map((request) => request.postDataJSON())).toEqual([
      { name: "Ana", email: "ana@example.com", whatsapp: "(48) 93618-2576", candle: slug },
    ]);
  });
}

test("declining sends nothing, returns to the top and is remembered on every reading", async ({ page }) => {
  const sent = await captureContacts(page);
  await page.goto(readingUrl("belem"));
  await expect(dialog(page)).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 600));
  await dialog(page).getByRole("button", { name: "Não tenho interesse" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  for (const { slug } of readings) {
    await page.goto(readingUrl(slug), { waitUntil: "networkidle" });
    await expect(dialog(page)).toBeHidden();
  }
  expect(sent).toHaveLength(0);
});

test("Escape closes the dialog for good", async ({ page }) => {
  await page.goto(readingUrl("tesouros"));
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await page.reload({ waitUntil: "networkidle" });
  await expect(dialog(page)).toBeHidden();
});

test("an empty form closes without a request", async ({ page }) => {
  const sent = await captureContacts(page);
  await page.goto(readingUrl("belem"));
  await dialog(page).getByRole("button", { name: "Continuar" }).click();
  await expect(dialog(page)).toBeHidden();
  expect(sent).toHaveLength(0);
});

test("a failed save still opens the reading", async ({ page }) => {
  await captureContacts(page, "error");
  await page.goto(readingUrl("belem"));
  await dialog(page).getByLabel("Seu nome").fill("Ana");
  await dialog(page).getByRole("button", { name: "Continuar" }).click();
  await expect(dialog(page)).toBeHidden();
});

test("a save that hangs opens the reading after 8 seconds", async ({ page }) => {
  await page.clock.install();
  await captureContacts(page, "hang");
  await page.goto(readingUrl("belem"));
  await dialog(page).getByLabel("Seu nome").fill("Ana");
  await dialog(page).getByRole("button", { name: "Continuar" }).click();
  await page.clock.runFor(7000);
  await expect(dialog(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(dialog(page)).toBeHidden();
});

for (const [title, script] of [
  ["has no showModal", () => Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal")],
  [
    "throws in showModal",
    () => {
      HTMLDialogElement.prototype.showModal = () => {
        throw new Error("refused");
      };
    },
  ],
] as const) {
  test(`the reading stays on screen in a browser that ${title}`, async ({ page }) => {
    await page.addInitScript(script);
    await page.goto(readingUrl("belem"), { waitUntil: "networkidle" });
    await expect(page.getByText("Emanuel, Deus conosco!")).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });
}
