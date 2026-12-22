import { expect, readings, readingUrl, test } from "./test";

// No answer about cookies: a reading measures without asking.
test.use({ cookies: null });

for (const { slug, name, first } of readings) {
  const url = readingUrl(slug);

  test.describe(name, () => {
    for (const source of ["vela", "feira-fhop"]) {
      test(`opens from the ${source} QR code`, async ({ page }) => {
        const printed = `${url}?utm_source=${source}&utm_medium=qr&utm_campaign=natal-2026&utm_content=${slug}`;
        const response = await page.goto(printed);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveText(name);
        expect(new URL(page.url()).search).toBe(new URL(printed, page.url()).search);
      });
    }

    test("redirects to the trailing slash and keeps the query", async ({ request }) => {
      const response = await request.get(`${url.slice(0, -1)}?utm_source=vela`, { maxRedirects: 0 });
      expect(response.status()).toBe(301);
      expect(response.headers().location).toBe(`${url}?utm_source=vela`);
    });

    test("sends the reading and its metadata in the HTML", async ({ request }) => {
      const html = await (await request.get(url)).text();
      expect(html).toContain(first);
      expect(html).toContain(`<title>${name} · Coleção de Natal · Romantize</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://romantize.com${url}"/>`);
      expect(html).toContain('property="og:title"');
      expect(html).toContain('name="description"');
      expect(html).toContain('name="theme-color"');
    });

    test("stays readable when no script loads", async ({ page }) => {
      await page.route("**/static/*.js", (route) => route.abort());
      await page.goto(url);
      await expect(page.getByText(first)).toBeVisible();
    });

    test("loads the Google tag once", async ({ page }) => {
      await page.goto(url, { waitUntil: "load" });
      await expect(page.locator('script[src*="GTM-5RGXKTBG"]')).toHaveCount(1);
    });
  });
}
