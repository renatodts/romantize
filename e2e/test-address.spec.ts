import { expect, readingUrl, test } from "./test";

test.use({ cookies: null });

test("the test address works without loading the Google tag", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      document.documentElement.dataset.blocked = `${document.documentElement.dataset.blocked ?? ""} ${event.blockedURI}`;
    });
  });
  await page.goto(`http://localhost:4174${readingUrl("belem")}`);
  const dialog = page.getByRole("dialog", { name: "A sua vela chegou." });
  await dialog.getByRole("button", { name: "Não tenho interesse" }).click();
  await expect(dialog).toBeHidden();
  const blocked = await page.locator("html").getAttribute("data-blocked");
  expect(blocked?.trim().split(" ")).toEqual([
    "https://www.googletagmanager.com/gtm.js?id=GTM-5RGXKTBG",
  ]);
});
