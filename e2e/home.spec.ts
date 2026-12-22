import { expect, test } from "./test";

test("sends the page, its metadata and the store data in the HTML", async ({ request }) => {
  const response = await request.get("/");
  expect(response.headers()["x-catalog"]).toBe("fresh");
  const html = await response.text();
  expect(html).toContain("Três fragrâncias para desacelerar");
  // This store does not sell, so nothing offers it.
  expect(html).not.toContain("Comprar");
  expect(html).toContain('"telephone":"+5548936182576"');
  expect(html).toContain("<title>Romantize Home · Velas artesanais</title>");
  expect(html).toContain('<link rel="canonical" href="https://romantize.com/"/>');
  expect(html).toContain('"@type":"Store"');
  expect(html.match(/GTM-5RGXKTBG/g)).toHaveLength(1);
});

test("the names at the bottom go to each photo, and the current one stands out", async ({ page }) => {
  await page.goto("/");
  const names = page.getByRole("navigation", { name: "Nesta página" });
  await expect(names.getByRole("link")).toHaveText(["Pequenos Rituais", "Natal", "Todas as velas", "Nossa história"]);
  await expect(names.locator("[aria-current]")).toHaveText("Pequenos Rituais");
  await names.getByRole("link", { name: "Natal" }).click();
  await expect(names.locator("[aria-current]")).toHaveText("Natal");
  await expect(names).toBeInViewport();
  await page.getByRole("link", { name: "Ver a coleção: Natal" }).click();
  await expect(page).toHaveURL("/colecoes/natal-2026");
});

test("the header is clear over the photos and white after them", async ({ page }) => {
  const header = page.getByRole("banner").first();
  await page.goto("/");
  await expect(header).toHaveClass(/is-clear/);
  await page.goto("/colecoes/pequenos-rituais");
  await expect(header).toHaveClass(/is-clear/);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(header).toHaveClass(/is-solid/);
});

test("the menu opens, closes in three ways, and gives the focus back", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Abrir o menu" });
  const menu = page.getByRole("dialog", { name: "Menu" });
  const ways = [
    () => page.keyboard.press("Escape"),
    () => menu.getByRole("button", { name: "Fechar" }).click(),
    () => page.mouse.click(1000, 300),
  ];
  for (const close of ways) {
    await button.click();
    await expect(menu).toBeVisible();
    await close();
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
  }
  await button.click();
  await menu.getByRole("link", { name: "Pequenos Rituais" }).click();
  await expect(page).toHaveURL("/colecoes/pequenos-rituais");
});

test("stays readable when no script loads", async ({ page }) => {
  await page.route("**/static/*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pequenos Rituais" })).toBeVisible();
});

for (const path of ["/nada", "/natal-2026/nao-existe/", "/velas/nao-existe", "/colecoes/nao-existe"]) {
  test(`${path} answers 404 and leads to the candles`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver todas as velas" })).toHaveAttribute("href", "/velas");
  });
}
