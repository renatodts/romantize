import type { Page } from "@playwright/test";
import { expect, test } from "./test";

test.use({ baseURL: "http://localhost:4179", cookies: null, locale: "pt-BR" });

// Each test is a visitor of its own, because the store limits the orders of one address.
test.beforeEach(({ context }, { line }) => context.setExtraHTTPHeaders({ "x-forwarded-for": `visitor-${line}` }));

const field = (page: Page, name: string) => page.getByRole("textbox", { name });

const carriers = (page: Page) => page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio");
const sideBag = (page: Page) => page.getByRole("dialog", { name: "Sua sacola" });

async function addCandle(page: Page, slug: string, size?: string) {
  await page.goto(`/velas/${slug}`);
  if (size) await page.getByRole("button", { name: size, exact: true }).click();
  await page.getByRole("button", { name: "Adicionar" }).first().click();
  await expect(sideBag(page)).toBeVisible();
}

async function openCheckout(page: Page, slug = "calma") {
  await addCandle(page, slug);
  await sideBag(page).getByRole("link", { name: "Finalizar compra" }).click();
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

test("buys two candles, from their pages to the confirmed payment", async ({ page }) => {
  test.setTimeout(90_000);
  const measured: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("googletagmanager") && /checkout|pedidos/.test(page.url())) measured.push(request.url());
  });
  // Someone who accepted cookies is not measured here either.
  await page.addInitScript(() => localStorage.setItem("romantize-cookies", "yes"));
  await page.setViewportSize({ width: 390, height: 812 });
  await addCandle(page, "calma", "100 g");
  await openCheckout(page, "doce-entardecer");
  await expect(page.getByText("Loja em teste.")).toBeVisible();
  await expect(page.getByText("2 velas", { exact: true })).toBeVisible();
  await fillCustomer(page);
  await expect(field(page, "CPF")).toHaveValue("529.982.247-25");
  await expect(field(page, "CEP")).toHaveValue("01310-100");
  expect(await fitsScreen(page)).toBe(true);

  const options = carriers(page);
  await expect(options).toHaveCount(2);
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toHaveText("Escolha uma forma de entrega para continuar.");
  await options.first().check();
  await expect(page.locator("dd.total")).toHaveText(/R\$/);
  const total = await page.locator("dd.total").innerText();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();

  await expect(page).toHaveURL(/\/pedidos\/\d+#[\w-]{20,}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o pagamento");
  await expect(page.getByRole("img", { name: "QR code do Pix" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText(total);
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText("1 × Calma, 100 g");
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText("1 × Doce Entardecer, 170 g");
  // What was bought left the bag.
  await expect(page.getByRole("link", { name: "Sacola, 0 velas" })).toBeVisible();
  expect(await fitsScreen(page)).toBe(true);
  // Without its key the order stays closed.
  const url = page.url();
  const answer = await page.request.get(`/api/orders/${url.match(/pedidos\/(\d+)/)?.[1]}`);
  expect(answer.status()).toBe(404);

  // Nobody touches the page: the simulated payment comes, and it changes by itself.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado", { timeout: 60_000 });
  await expect(page.getByText("Obrigado, Ana!")).toBeVisible();
  expect(measured).toEqual([]);
});

async function orderByCard(page: Page) {
  await openCheckout(page, "tesouros");
  await fillCustomer(page);
  await carriers(page).first().check();
  await page.getByRole("radio", { name: /^Cartão/ }).check();
  await page.getByRole("button", { name: "Pagar com cartão" }).click();
  await expect(page.getByRole("button", { name: "Cartão" })).toHaveAttribute("aria-pressed", "true");
}

test("a card pays in installments, after another one was refused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await orderByCard(page);
  await expect(page.getByRole("img", { name: "QR code do Pix" })).toHaveCount(0);
  await page.getByRole("radio", { name: /^Recusado/ }).check();
  await page.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("não tem limite");
  expect(await fitsScreen(page)).toBe(true);
  await page.getByLabel("Parcelas").selectOption("3");
  await page.getByRole("radio", { name: "Aprovado", exact: true }).check();
  await page.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado");
  await expect(page.getByText("Você pagou com cartão em 3 vezes.")).toBeVisible();
});

test("a card in review leaves nothing else to pay", async ({ page }) => {
  await orderByCard(page);
  await page.getByRole("radio", { name: /^Em análise/ }).check();
  await page.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirmando o pagamento");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirmando o pagamento");
  await expect(page.getByRole("button", { name: "Pix" })).toHaveCount(0);
});

test("the way to pay can change on the order, from card to Pix and back", async ({ page }) => {
  await orderByCard(page);
  await page.getByRole("button", { name: "Pix" }).click();
  await expect(page.getByRole("img", { name: "QR code do Pix" })).toBeVisible();
  await page.getByRole("button", { name: "Cartão" }).click();
  await page.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(page.getByText("Você pagou com cartão.")).toBeVisible();
});

test("an order that was not paid is canceled after one question", async ({ page }) => {
  await openCheckout(page);
  await fillCustomer(page);
  await carriers(page).first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await page.getByRole("button", { name: "Cancelar pedido" }).click();
  const question = page.getByRole("group", { name: /^Cancelar o pedido \d+\?/ });
  await expect(question).toBeFocused();
  await expect(question).toContainText("Nada foi cobrado");
  await question.getByRole("button", { name: "Não, manter" }).click();
  await expect(page.getByRole("button", { name: "Cancelar pedido" })).toBeFocused();
  await page.keyboard.press("Enter");
  await question.getByRole("button", { name: "Sim, cancelar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedido cancelado");
  await expect(page.getByText("Nada foi cobrado neste pedido.")).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code do Pix" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancelar pedido" })).toHaveCount(0);
});

test("a paid order is not canceled by its customer, who asks the team for it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await orderByCard(page);
  await page.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado");
  const way = page.locator("p", { hasText: "Mudou de ideia?" });
  await expect(way).toContainText("até 7 dias depois de receber");
  const number = new URL(page.url()).pathname.split("/").pop();
  await expect(way.getByRole("link", { name: /@/ })).toHaveAttribute(
    "href",
    new RegExp(`^mailto:.+@.+\\?subject=Desist%C3%AAncia%20do%20pedido%20${number}$`),
  );
  await expect(way.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/\\d+\\?text=.*${number}`));
  await expect(page.getByRole("button", { name: /cancelar|desistir/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Pedir o cancelamento" }).click();
  await expect(page.getByRole("group", { name: /^Pedir o cancelamento do pedido \d+\?/ })).toBeFocused();
  expect(await fitsScreen(page)).toBe(true);
  await page.setViewportSize({ width: 390, height: 560 });
  await page.getByRole("button", { name: "Sim, pedir" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Em cancelamento");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Em cancelamento");
  await expect(page.getByText("a nossa equipe está cuidando dele")).toBeVisible();
  await expect(page.getByText("vamos preparar o seu pedido")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pedir o cancelamento" })).toHaveCount(0);
  expect(await fitsScreen(page)).toBe(true);
  // A parcel that nobody could deliver is not promised again.
  await page.route(/\/api\/orders\/\d+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), stage: "undelivered" } });
  });
  await page.reload();
  await expect(page.getByText("a nossa equipe está cuidando dele")).toBeVisible();
  await expect(page.getByText("combinar a nova entrega")).toHaveCount(0);
});

test("the Pix code can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openCheckout(page);
  await fillCustomer(page);
  await carriers(page).first().check();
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
  await carriers(page).first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(field(page, "CPF")).toBeFocused();
  await expect(field(page, "CPF")).toHaveAccessibleDescription(/Este CPF não existe/);
  await expect(field(page, "Nome completo")).toHaveValue("Ana Souza");
});

test("nothing can be pressed or typed before the page is ready, so nothing is lost", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://localhost:4179/velas/calma");
  await expect(page.getByRole("button", { name: "Adicionar" }).first()).toBeDisabled();
  await page.goto("http://localhost:4179/checkout");
  await expect(field(page, "Nome completo")).toBeDisabled();
  await context.close();
});

test("the bag changes quantities, quotes by CEP, and stays in the browser", async ({ page, context }) => {
  await addCandle(page, "calma", "170 g");
  const button = page.locator(".candle-buy").getByText("Adicionado");
  await expect(button).toBeVisible();
  await expect(page.locator(".candle-buy").getByText("Adicionar")).toBeVisible();
  const bag = sideBag(page);
  await expect(bag.getByText("Calma 170 g")).toBeVisible();
  await expect(bag.locator(".bag-total")).toHaveText(/R\$\s65$/);
  await bag.getByRole("link", { name: "Abrir a sacola" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua sacola");
  const quantity = page.getByRole("group", { name: "Quantidade de Calma, 170 g" });
  await expect(quantity.getByRole("button", { name: "Menos uma" })).toHaveAttribute("aria-disabled", "true");
  await quantity.getByRole("button", { name: "Mais uma" }).click();
  await expect(quantity).toContainText("2");
  await expect(page.locator(".bag-total")).toHaveText(/R\$\s130$/);
  await expect(page.getByRole("link", { name: "Sacola, 2 velas" })).toBeVisible();
  await field(page, "CEP, para saber o frete").fill("01310100");
  await expect(page.getByText("Correios SEDEX, até")).toBeVisible();

  // Another tab sees the change, and the first one sees what the other does.
  const other = await context.newPage();
  await other.goto("/sacola");
  await other.getByRole("button", { name: "Remover Calma, 170 g" }).click();
  await expect(other.getByText("Sua sacola está vazia.")).toBeVisible();
  await expect(page.getByText("Sua sacola está vazia.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver as velas" })).toHaveAttribute("href", "/velas");
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua sacola está vazia");
});

test("units that ended bring the quantity down before anything is ordered", async ({ page }) => {
  await addCandle(page, "belem");
  await sideBag(page).getByRole("button", { name: "Mais uma" }).click();
  await sideBag(page).getByRole("link", { name: "Finalizar compra" }).click();
  await fillCustomer(page);
  await carriers(page).first().check();
  await page.request.post("/testing/stock/belem/1");
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toContainText("Não há mais tantas unidades.");
  await expect(page.getByText("Só resta 1 agora")).toBeVisible();
  await expect(page.getByText("1 vela", { exact: true })).toBeVisible();
  await expect(field(page, "Nome completo")).toHaveValue("Ana Souza");
  await carriers(page).first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o pagamento");
});

test("a pickup asks for no address, and says why when it is refused", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await openCheckout(page, "grande-alegria");
  await field(page, "Nome completo").fill("Ana Souza");
  await field(page, "Email").fill("ana@example.com");
  await field(page, "WhatsApp").fill("48936182576");
  await field(page, "CPF").fill("52998224725");
  await page.getByRole("radio", { name: /Retirar em Florianópolis/ }).check();
  await expect(field(page, "CEP")).toHaveCount(0);
  await expect(page.locator("dd.total")).toHaveText(/R\$\s70$/);
  expect(await fitsScreen(page)).toBe(true);

  await page.route("**/api/orders", (route) => route.fulfill({ status: 409, json: { error: { code: "no_pickup" } } }), {
    times: 1,
  });
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toContainText("A retirada deixou de ser oferecida");
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText("Retirada em Florianópolis");
  await expect(page.getByRole("region", { name: "Seu pedido" })).toContainText("combina pelo WhatsApp");
  await expect(page.locator("address")).toHaveCount(0);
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
  await expect(carriers(page)).toHaveCount(2);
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
  await carriers(page).first().check();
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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o pagamento");
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBe(requests[1]);
});

test("a sold out candle leaves the order, and WhatsApp stays", async ({ page }) => {
  await addCandle(page, "clara-manha");
  await page.request.post("/testing/stock/clara-manha/0");
  await page.reload();
  await expect(page.getByText("Esgotada neste tamanho").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Falar no WhatsApp" })).toBeVisible();
  await page.goto("/sacola");
  await expect(page.getByRole("listitem").getByText("Esgotada neste tamanho")).toBeVisible();
  await expect(page.getByText("Nada na sacola pode ser comprado agora.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Finalizar compra" })).toHaveCount(0);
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
  // The empty one passes by "Como receber".
  for (const text of ["Ana Souza", "ana@example.com", "48936182576", "52998224725", "", "01310100"]) {
    await page.keyboard.type(text);
    await page.keyboard.press("Tab");
  }
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await page.keyboard.press("Tab");
  await page.keyboard.type("1000");
  await expect(carriers(page)).toHaveCount(2);
  for (let left = 5; left; left--) await page.keyboard.press("Tab");
  await expect(carriers(page).first()).toBeFocused();
  await page.keyboard.press("Space");
  expect(await fitsScreen(page)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o pagamento");
});

test("the bag waits for the visitor's answer to load the Google tag, and the purchase never has it", async ({ page }) => {
  const canMeasure = () => page.evaluate(() => "loadGoogleTag" in window);
  const tags = page.locator('script[src*="googletagmanager"]');
  await addCandle(page, "calma");
  await page.goto("/sacola");
  expect(await canMeasure()).toBe(true);
  await expect(tags).toHaveCount(0);
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua compra");
  expect(await canMeasure()).toBe(false);
  await page.goto("/pedidos/1");
  expect(await canMeasure()).toBe(false);
});

test("the help pages tell how the store works", async ({ page }) => {
  await page.goto("/ajuda");
  await expect(page.getByText("Posso cancelar?")).toBeVisible();
  await expect(page.getByText("Posso retirar em Florianópolis?")).toBeVisible();
  await page.goto("/envio-e-trocas");
  await expect(page.getByText("Enquanto não pagou, você cancela na página do pedido.")).toBeVisible();
  await page.goto("/termos");
  await expect(page.getByText("por Pix ou com cartão")).toBeVisible();
  await page.goto("/privacidade");
  await expect(page.getByText("os dados dele são digitados em um formulário do Mercado Pago")).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`the bag, the purchase and the order fit ${width} px, and Tab reaches all of their controls`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const check = async () => {
      expect(await fitsScreen(page)).toBe(true);
      const main = page.getByRole("main");
      const wanted = await main.evaluate((element) => {
        const controls = [...element.querySelectorAll<HTMLElement>("a[href], button, input, select")];
        // One stop for each group of radios.
        const stops = controls.filter(
          (control) =>
            control.checkVisibility() &&
            !control.matches(":disabled") &&
            !(control instanceof HTMLInputElement && control.type === "radio" && !control.checked),
        );
        for (const [index, stop] of stops.entries()) stop.dataset.stop = String(index);
        element.setAttribute("tabindex", "-1");
        element.focus();
        return stops.length;
      });
      expect(wanted).toBeGreaterThan(0);
      const reached = new Set<string>();
      for (let presses = 0; presses < wanted + 5; presses++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.stop);
        if (stop) reached.add(stop);
      }
      expect(reached.size).toBe(wanted);
    };
    await addCandle(page, "calma");
    await page.goto("/sacola");
    await expect(page.getByRole("link", { name: "Finalizar compra" })).toBeVisible();
    await check();
    await page.getByRole("link", { name: "Finalizar compra" }).click();
    await fillCustomer(page);
    await carriers(page).first().check();
    await check();
    await page.getByRole("button", { name: "Pagar com Pix" }).click();
    await expect(page.getByRole("button", { name: "Cancelar pedido" })).toBeVisible();
    await check();
  });
}

test("buys from the photos of the home, on a phone and with the keyboard on a computer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto("/");
  const open = page.getByRole("button", { name: "Comprar: Pequenos Rituais" });
  const panel = page.getByRole("dialog", { name: "Pequenos Rituais" });
  await open.click();
  await panel.getByRole("group", { name: "Tamanho de Calma" }).getByRole("button", { name: "100 g" }).click();
  const add = panel.getByRole("button", { name: "Adicionar Calma, 100 g" });
  await add.click();
  await expect(panel.getByRole("button", { name: "Adicionado Calma, 100 g" })).toBeVisible();
  await expect(panel.getByText("1 vela na sacola.")).toBeVisible();
  expect(await fitsScreen(page)).toBe(true);
  expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(open).toBeFocused();
  await page.keyboard.press("Enter");
  await panel.getByRole("button", { name: "Adicionar Doce Entardecer, 170 g" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByText("2 velas na sacola.")).toBeVisible();
  await panel.getByRole("link", { name: "Abrir a sacola" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Calma" })).toContainText("100 g");
  await expect(page.getByRole("listitem").filter({ hasText: "Doce Entardecer" })).toContainText("170 g");
});

test("the home says when the bag takes no more of a candle", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Comprar: Pequenos Rituais" }).click();
  const calma = page.getByRole("dialog").getByRole("listitem").filter({ hasText: "Calma" });
  const add = calma.getByRole("button", { name: / Calma, 170 g$/ });
  for (let unit = 1; unit <= 10; unit++) {
    await add.click();
    await expect(page.getByText(unit === 1 ? "1 vela na sacola." : `${unit} velas na sacola.`)).toBeVisible();
  }
  await add.click();
  await expect(add).toHaveText(/^Já está no limite/);
  await expect(page.getByText("10 velas na sacola.")).toBeVisible();
});

test("a candle without stock control is bought with nothing counted", async ({ page }) => {
  // In this order, so that it never ends for the other tests that buy it.
  await page.request.post("/testing/untracked/tesouros");
  await page.request.post("/testing/stock/tesouros/0");
  await openCheckout(page, "tesouros");
  await fillCustomer(page);
  await carriers(page).first().check();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Falta só o pagamento");
  await page.goto("/velas/tesouros");
  await expect(page.getByRole("button", { name: "Adicionar" }).first()).toBeVisible();
});
