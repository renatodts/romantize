import type { Page } from "@playwright/test";
import { expect, test } from "./test";

const names = (page: Page) => page.locator(".cards").getByRole("heading");

test("a search finds candles by scent and moment, and stays in the address", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Pesquisar" }).click();
  const field = page.getByRole("searchbox");
  await expect(field).toBeFocused();
  await field.fill("NOITE");
  await field.press("Enter");
  await expect(page).toHaveURL("/busca?q=NOITE");
  await expect(names(page)).toHaveText(["Calma"]);
  await expect(page.getByText("1 vela para “NOITE”")).toBeVisible();
  await expect(field).toHaveValue("NOITE");
  await field.fill("vela de natal");
  await page.getByRole("button", { name: "Pesquisar" }).click();
  await expect(names(page)).toHaveText(["Grande Alegria", "Tesouros", "Belém"]);
});

test("a search that finds nothing offers the candles and the scents", async ({ page }) => {
  await page.goto("/busca?q=%3Cb%3Ebaunilha");
  await expect(page.getByRole("heading", { name: "Nenhuma vela para “<b>baunilha”" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Ver todas as velas" })).toHaveAttribute("href", "/velas");
  await page.getByRole("link", { name: "Cereja & Avelã" }).click();
  await expect(names(page)).toHaveText(["Doce Entardecer"]);
});

test("the results come in the HTML, out of the search engines", async ({ request }) => {
  const found = await (await request.get("/busca?q=lavanda")).text();
  expect(found).toContain("<h2>Calma</h2>");
  expect(found).toContain('<meta name="robots" content="noindex"/>');
  expect(await (await request.get("/busca")).text()).not.toContain("noindex");
});

test("without the API, the search says that the candles did not load", async ({ page }) => {
  const response = await page.goto("http://localhost:4176/busca?q=lavanda");
  expect(response?.status()).toBe(503);
  await expect(page.getByRole("heading", { name: "As velas não carregaram" })).toBeVisible();
});
