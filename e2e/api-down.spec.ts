import { expect, readings, readingUrl, test } from "./test";

test.use({ baseURL: "http://localhost:4176" });

test("the home opens without the API: no price, no WhatsApp number it cannot know", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["x-catalog"]).toBe("none");
  await expect(page.getByRole("heading", { name: "Todas as velas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nossa história" })).toBeAttached();
  await expect(page.locator('a[href*="wa.me"], a[href^="/colecoes/"]')).toHaveCount(0);
  await expect(page.locator(".photo-section img")).toHaveCount(2);
  await expect(page.locator("body")).not.toContainText("R$");
});

for (const path of ["/velas", "/velas/calma", "/colecoes/pequenos-rituais"]) {
  test(`${path} says that the candles did not load, and may be tried again`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(503);
    await expect(page.getByRole("heading", { name: "As velas não carregaram" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Tentar de novo" })).toHaveAttribute("href", path);
  });
}

for (const { slug, first } of readings) {
  test(`the reading of ${slug} opens without the API`, async ({ request }) => {
    const response = await request.get(readingUrl(slug));
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(first);
  });
}
