import { expect, readingUrl, test } from "./test";

const pages = [
  { url: "/", text: "Três fragrâncias para desacelerar", bodyId: "topo", font: "Romantize Sans" },
  { url: readingUrl("belem"), text: "E na sua casa, há espaço para Deus?", bodyId: "", font: "Cormorant" },
];

const failures = {
  "lacks an API React Router needs": () => Reflect.deleteProperty(window, "TextEncoderStream"),
  "throws while React starts": () => {
    Object.defineProperty(Document.prototype, "addEventListener", {
      value: () => {
        throw new Error("refused");
      },
    });
  },
  "throws in an effect of the page": () => {
    const listen = window.addEventListener;
    window.addEventListener = ((type: string, ...rest: [never]) => {
      if (type === "scroll") throw new Error("refused");
      listen.call(window, type, ...rest);
    }) as typeof window.addEventListener;
  },
};

for (const { url, text, bodyId, font } of pages) {
  for (const [failure, script] of Object.entries(failures)) {
    test(`${url} stays on screen in a browser that ${failure}`, async ({ page }) => {
      await page.addInitScript(script);
      await page.goto(url, { waitUntil: "networkidle" });
      await expect(page.getByText(text, { exact: true })).toBeVisible();
      await expect(page.getByText("Application Error")).toHaveCount(0);
      expect(await page.locator("body").evaluate((body) => body.id)).toBe(bodyId);
      const heading = page.locator("h1");
      expect(await heading.evaluate((h1) => getComputedStyle(h1).fontFamily)).toContain(font);
    });
  }

  test(`${url} works in a browser without Array.prototype.at`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => Reflect.deleteProperty(Array.prototype, "at"));
    await page.goto(url, { waitUntil: "networkidle" });
    await expect(page.getByText(text, { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}
