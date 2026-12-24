import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";

const pages = ["/nossa-historia", "/como-acender", "/ajuda", "/envio-e-trocas", "/privacidade", "/termos", "/busca", "/busca?q=lavanda"];
const phone = { width: 390, height: 812 };
const names = (page: Page) => page.getByRole("main").getByRole("listitem").getByRole("heading");
const message = async (link: Locator) => new URL((await link.getAttribute("href")) ?? "").searchParams.get("text");

test("a size changes the price, the first photo and the WhatsApp message", async ({ page }) => {
  await page.goto("/velas/calma");
  const order = page.getByRole("link", { name: "Pedir no WhatsApp" });
  const photo = page.getByRole("article").getByRole("img").first();
  await expect(page.locator(".candle-price")).toHaveText("R$ 65");
  await expect(photo).toHaveAttribute("src", "/assets/calma-170.jpg");
  expect(await order.getAttribute("href")).toContain("https://wa.me/5548936182576?");
  expect(await message(order)).toBe("Olá! Gostaria de saber mais sobre a vela Calma, 170 g.");

  await page.getByRole("button", { name: "100 g" }).click();
  await expect(page.getByRole("button", { name: "100 g" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".candle-price")).toHaveText("R$ 50");
  await expect(photo).toHaveAttribute("src", "/assets/calma-100.jpg");
  expect(await message(order)).toBe("Olá! Gostaria de saber mais sobre a vela Calma, 100 g.");
});

test("an address opens the candle with a size chosen, and with the photo of that size when shared", async ({ page, request }) => {
  await page.goto("/velas/calma?tamanho=100-g");
  await expect(page.getByRole("button", { name: "100 g" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".candle-price")).toHaveText("R$ 50");
  await expect(page.getByRole("article").getByRole("img").first()).toHaveAttribute("src", "/assets/calma-100.jpg");
  await page.getByRole("button", { name: "170 g" }).click();
  await expect(page.locator(".candle-price")).toHaveText("R$ 65");

  const html = await (await request.get("/velas/calma?tamanho=100-g")).text();
  expect(html).toMatch(/property="og:image" content="[^"]*\/assets\/calma-100\.jpg"/);
  expect(html).toContain('<link rel="canonical" href="https://romantize.com/velas/calma"/>');
  await page.goto("/velas/calma?tamanho=999-g");
  await expect(page.locator(".candle-price")).toHaveText("R$ 65");
});

test("the candle page carries its own metadata and prices", async ({ request }) => {
  const html = await (await request.get("/velas/calma")).text();
  expect(html).toContain("<title>Vela Calma, Lavanda Francesa · Romantize</title>");
  expect(html).toContain('<link rel="canonical" href="https://romantize.com/velas/calma"/>');
  expect(html).toContain('"price":"65.00"');
  expect(html).toContain("/assets/calma-170.jpg");
});

test("the side panels and the related candles open", async ({ page }) => {
  await page.goto("/velas/calma");
  for (const [name, text] of [
    ["Detalhes da vela", "Lavanda Francesa"],
    ["Envio", "Enviamos para todo o Brasil."],
    ["Como acender", "apare o pavio"],
  ] as const) {
    await page.getByRole("button", { name }).click();
    const panel = page.getByRole("dialog", { name });
    await expect(panel.getByText(text)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  }
  const related = page.getByRole("region", { name: "Combina com" }).getByRole("link");
  await expect(related).toHaveCount(3);
  await related.filter({ hasText: "Clara Manhã" }).click();
  await expect(page).toHaveURL("/velas/clara-manha");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clara Manhã");
});

test("on a phone the order bar comes when the button leaves the screen", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto("/velas/calma");
  const bar = page.getByRole("link", { name: "Pedir", exact: true });
  await expect(page.getByRole("link", { name: "Pedir no WhatsApp" })).toBeInViewport();
  await expect(bar).toBeHidden();
  await page.getByRole("button", { name: "100 g" }).click();
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await expect(bar).toBeVisible();
  expect(await message(bar)).toContain("vela Calma, 100 g.");
});

test("filters say how many candles they give, and stay in the address", async ({ page }) => {
  await page.goto("/velas?ordem=nome");
  await expect(names(page)).toHaveCount(6);
  await page.getByRole("button", { name: "Filtros" }).click();
  const panel = page.getByRole("dialog", { name: "Filtros" });
  await panel.getByLabel("Lavanda Francesa").check();
  await panel.getByLabel("Chá Branco").check();
  await expect(panel.getByRole("button", { name: "Ver 2 velas" })).toBeVisible();
  await panel.getByLabel("150 g").check();
  await expect(panel.getByRole("button", { name: "Nenhuma vela" })).toBeVisible();
  await panel.getByLabel("150 g").uncheck();
  await panel.getByRole("button", { name: "Ver 2 velas" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL("/velas?ordem=nome&aroma=cha-branco&aroma=lavanda-francesa");
  await expect(names(page)).toHaveText(["Calma", "Clara Manhã"]);

  await page.reload();
  await expect(names(page)).toHaveText(["Calma", "Clara Manhã"]);
  await page.goBack();
  await expect(names(page)).toHaveCount(6);
  await page.goForward();
  await page.getByRole("button", { name: "Filtros (2)" }).click();
  await expect(panel.getByLabel("Chá Branco")).toBeChecked();
  await panel.getByRole("link", { name: "Limpar" }).click();
  await expect(page).toHaveURL("/velas?ordem=nome");
  await expect(names(page)).toHaveCount(6);
});

test("clearing also unticks what was not applied", async ({ page }) => {
  await page.goto("/velas");
  const panel = page.getByRole("dialog", { name: "Filtros" });
  await page.getByRole("button", { name: "Filtros" }).click();
  await panel.getByLabel("Chá Branco").check();
  await panel.getByRole("link", { name: "Limpar" }).click();
  await page.getByRole("button", { name: "Filtros" }).click();
  await expect(panel.getByLabel("Chá Branco")).not.toBeChecked();
  await expect(panel.getByRole("button", { name: "Ver 6 velas" })).toBeVisible();
});

test("a collection's page takes no other collection from the address", async ({ page }) => {
  await page.goto("/colecoes/natal-2026?colecao=pequenos-rituais");
  await expect(names(page)).toHaveCount(3);
});

test("on a phone the WhatsApp corner leaves only where there is an order button", async ({ page }) => {
  await page.setViewportSize(phone);
  const corner = page.locator(".whatsapp-corner");
  await page.goto("/velas/calma");
  await expect(corner).toBeHidden();
  await page.goto("/velas/nao-existe");
  await expect(corner).toBeVisible();
});

test("order and view change from their controls", async ({ page }) => {
  await page.goto("/velas");
  await expect(names(page).first()).toHaveText("Doce Entardecer");
  await page.getByText("Ordenar", { exact: true }).click();
  await page.getByRole("link", { name: "Maior preço" }).click();
  await expect(names(page).first()).toHaveText("Grande Alegria");
  await expect(page.getByRole("link", { name: "Menor preço" })).toBeHidden();

  const columns = () =>
    page.locator(".cards").evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(" ").length);
  expect(await columns()).toBe(4);
  for (const [view, count] of [["2", 3], ["1", 2]] as const) {
    await page.getByRole("link", { name: `Vista ${view}` }).click();
    await expect.poll(columns).toBe(count);
  }
  await expect(page).toHaveURL("/velas?ordem=maior-preco&vista=1");
  await page.setViewportSize(phone);
  expect(await columns()).toBe(1);
  await page.getByRole("link", { name: "Vista 2" }).click();
  await expect.poll(columns).toBe(2);
});

test("the address alone filters, before any script runs", async ({ request }) => {
  const html = await (await request.get("/velas?colecao=natal&ordem=nome")).text();
  const list = html.slice(html.indexOf('class="cards'), html.indexOf("<footer"));
  expect([...list.matchAll(/<h2>([^<]+)/g)].map(([, name]) => name)).toEqual(["Belém", "Grande Alegria", "Tesouros"]);
});

test("a filter that finds nothing offers to clear", async ({ page }) => {
  await page.goto("/colecoes/natal-2026?tamanho=100-g&vista=2");
  await expect(page.getByRole("heading", { name: "Nenhuma vela com esses filtros" })).toBeVisible();
  await page.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(page).toHaveURL("/colecoes/natal-2026?vista=2");
  await expect(names(page)).toHaveText(["Grande Alegria", "Tesouros", "Belém"]);
});

for (const path of ["/", "/velas", "/colecoes/pequenos-rituais", "/velas/grande-alegria", "/nada", ...pages]) {
  test(`${path} fits from 320 to 1920 px, and a finger reaches every control`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const width of [1920, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
    }
    const small = await page.locator("a:visible, button:visible, summary:visible").evaluateAll((controls) =>
      controls
        .filter((control) => !control.matches(".skip") && control.getBoundingClientRect().height < 43.5)
        .map((control) => control.outerHTML.slice(0, 120)),
    );
    expect(small).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("nothing moves for who asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/velas");
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  expect(await page.getByRole("dialog").evaluate((panel) => getComputedStyle(panel).animationName)).toBe("none");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
});
