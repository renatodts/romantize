import { expect, readings, readingUrl, test } from "./test";

test.use({ baseURL: "http://localhost:4176" });

test("the home opens without the API: no candle, no price, no WhatsApp number it cannot know", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["x-catalog"]).toBe("none");
  await expect(page.getByRole("heading", { name: "Não vendemos velas." })).toBeVisible();
  await expect(page.getByRole("link", { name: "@romantize.home" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.locator('a[href*="wa.me"], a[href="#natal"], a[href="#rituais"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("R$");
});

for (const { slug, first } of readings) {
  test(`the reading of ${slug} opens without the API`, async ({ request }) => {
    const response = await request.get(readingUrl(slug));
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain(first);
  });
}
