import type { Page } from "@playwright/test";
import { expect, test } from "./test";

test.use({ baseURL: "http://localhost:4179", cookies: null, locale: "pt-BR" });

const field = (page: Page, name: string) => page.getByRole("textbox", { name });

async function openCheckout(page: Page, slug = "calma") {
  await page.goto(`/velas/${slug}`);
  await page.getByRole("link", { name: "Comprar" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua compra");
}

async function fillCustomer(page: Page) {
  await field(page, "Nome completo").fill("Ana Souza");
  await field(page, "Email").fill("ana@example.com");
  await field(page, "WhatsApp").fill("48936182576");
  await field(page, "CPF").fill("52998224725");
  await field(page, "CEP").fill("01310100");
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await field(page, "Número").fill("1000");
}

const fitsScreen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("buys one candle, from its page to the confirmed payment", async ({ page }) => {
  test.setTimeout(60_000);
  const measured: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("googletagmanager") && /checkout|pedidos/.test(page.url())) measured.push(request.url());
  });
  // Someone who accepted cookies is not measured here either.
  await page.addInitScript(() => localStorage.setItem("romantize-cookies", "yes"));
  await page.setViewportSize({ width: 390, height: 812 });
  await openCheckout(page);
  await expect(page.getByText("Loja em teste.")).toBeVisible();
  await fillCustomer(page);
  await expect(field(page, "CPF")).toHaveValue("529.982.247-25");
  await expect(field(page, "CEP")).toHaveValue("01310-100");
  expect(await fitsScreen(page)).toBe(true);

  const options = page.getByRole("radio");
  await expect(options).toHaveCount(2);
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toHaveText("Escolha uma forma de entrega para continuar.");
  await options.first().check();
  await expect(page.locator("dd.total")).toHaveText(/R\$/);
  const total = await page.locator("dd.total").innerText();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();

  await expect(page).toHaveURL(/\/pedidos\/\d+#[\w-]{20,}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o Pix");
  await expect(page.getByRole("img", { name: "QR code do Pix" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText(total);
  expect(await fitsScreen(page)).toBe(true);
  // Without its key the order stays closed.
  const url = page.url();
  const answer = await page.request.get(`/api/orders/${url.match(/pedidos\/(\d+)/)?.[1]}`);
  expect(answer.status()).toBe(404);

  // Nobody touches the page: the simulated payment comes, and it changes by itself.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado", { timeout: 40_000 });
  await expect(page.getByText("Obrigado, Ana!")).toBeVisible();
  expect(measured).toEqual([]);
});

test("the Pix code can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openCheckout(page);
  await fillCustomer(page);
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await page.getByRole("button", { name: "Copiar o código" }).click();
  await expect(page.getByText("Código copiado.")).toBeVisible();
  const code = await page.locator(".pix-code").innerText();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
});

test("a field that is wrong is named and gets the focus", async ({ page }) => {
  await openCheckout(page);
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(field(page, "CEP")).toBeFocused();
  await fillCustomer(page);
  await field(page, "CPF").fill("11111111111");
  await page.getByRole("radio").first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(field(page, "CPF")).toBeFocused();
  await expect(field(page, "CPF")).toHaveAccessibleDescription(/Este CPF não existe/);
  await expect(field(page, "Nome completo")).toHaveValue("Ana Souza");
});

test("the fields wait for the page, so that nothing typed early is lost", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://localhost:4179/velas/calma");
  const href = await page.getByRole("link", { name: "Comprar" }).first().getAttribute("href");
  await page.goto(`http://localhost:4179${href}`);
  await expect(field(page, "Nome completo")).toBeDisabled();
  await context.close();
});

test("a CEP nobody knows leaves the address to be typed", async ({ page }) => {
  await openCheckout(page);
  await field(page, "CEP").fill("99999999");
  await expect(page.getByText("Não achamos este CEP. Confira os números.")).toBeVisible();
  await field(page, "Rua").fill("Rua das Flores");
  await expect(field(page, "Rua")).toHaveValue("Rua das Flores");
});

test("another CEP does not keep the street of the last one", async ({ page }) => {
  await openCheckout(page);
  await fillCustomer(page);
  await field(page, "CEP").fill("88010000");
  await expect(page.getByText("Não achamos este CEP.")).toBeVisible();
  for (const name of ["Rua", "Bairro", "Cidade", "Estado"]) await expect(field(page, name)).toHaveValue("");
  await expect(field(page, "Número")).toHaveValue("1000");
});

test("without an answer about shipping there is another try, and WhatsApp", async ({ page }) => {
  let down = true;
  await page.route("**/api/shipping/quotes", (route) =>
    down ? route.fulfill({ status: 503, json: { error: { code: "unavailable" } } }) : route.continue(),
  );
  await openCheckout(page);
  await field(page, "CEP").fill("01310100");
  await expect(page.getByText("Não conseguimos confirmar o frete agora.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pedir ajuda no WhatsApp" })).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("radio")).toHaveCount(2);
});

test("an answer lost on the way does not make a second order", async ({ page }) => {
  let lost = 0;
  await page.route("**/api/orders", async (route) => {
    if (lost++) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await openCheckout(page);
  await fillCustomer(page);
  await page.getByRole("radio").first().check();
  const requests: string[] = [];
  const answers: number[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/orders")) requests.push(request.postDataJSON().requestKey);
  });
  page.on("response", (response) => {
    if (response.url().endsWith("/api/orders")) answers.push(response.status());
  });
  // Sent from inside a field that is only written properly when it is left.
  await field(page, "CPF").fill("52998224725");
  await field(page, "CPF").press("Enter");
  await expect(page.getByRole("alert")).toContainText("não é feito duas vezes");
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o Pix");
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBe(requests[1]);
});

test("a sold out candle cannot be bought, and WhatsApp stays", async ({ page }) => {
  await page.goto("/velas/clara-manha");
  const checkout = await page.getByRole("link", { name: "Comprar" }).first().getAttribute("href");
  await page.request.post("/testing/sell-out/clara-manha");
  // The page may show for a few seconds what it read before. The checkout and the API never sell it.
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Esgotada neste tamanho")).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 25_000 });
  await expect(page.getByRole("link", { name: "Comprar" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Falar no WhatsApp" })).toBeVisible();
  const response = await page.goto(checkout ?? "");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Esta vela esgotou");
});

test("an order link without its last part explains itself", async ({ page }) => {
  await page.goto("/pedidos/1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedido não encontrado");
});

test("the purchase can be made with the keyboard, on a wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openCheckout(page);
  await expect(field(page, "Nome completo")).toBeEnabled();
  await field(page, "Nome completo").focus();
  for (const text of ["Ana Souza", "ana@example.com", "48936182576", "52998224725", "01310100"]) {
    await page.keyboard.type(text);
    await page.keyboard.press("Tab");
  }
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await page.keyboard.press("Tab");
  await page.keyboard.type("1000");
  await expect(page.getByRole("radio")).toHaveCount(2);
  for (let left = 5; left; left--) await page.keyboard.press("Tab");
  await expect(page.getByRole("radio").first()).toBeFocused();
  await page.keyboard.press("Space");
  expect(await fitsScreen(page)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o Pix");
});
