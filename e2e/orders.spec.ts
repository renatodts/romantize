import { randomUUID } from "node:crypto";
import type { OrderAccess } from "@romantize/core";
import type { APIRequestContext, Page } from "@playwright/test";
import { joinTeam, teamSite } from "./team";
import { expect, test } from "./test";

test.use({ baseURL: teamSite, locale: "pt-BR" });
// One member of the team, whose session every test uses.
test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await joinTeam(browser, "bia@example.com");
});
test.afterAll(() => page.context().close());

let visitor = 0;
/** An order that a customer made and paid, with the simulated card. */
async function buy(request: APIRequestContext, name: string, pickup = false): Promise<OrderAccess> {
  const headers = { "x-forwarded-for": `buyer-${visitor++}` };
  const { products } = await (await request.get("/api/catalog")).json();
  const size = products.find(({ slug }: { slug: string }) => slug === "calma").sizes[0];
  const items = [{ sizeId: size.id, quantity: 1 }];
  const quoted = await (await request.post("/api/shipping/quotes", { headers, data: { cep: "01310100", items } })).json();
  const [option] = quoted.options;
  const response = await request.post("/api/orders", {
    headers,
    data: {
      ...{ name, email: "ana@example.com", whatsapp: "48936182576", cpf: "52998224725", cep: "01310100" },
      ...{ street: "Avenida Paulista", number: "1000", complement: "", district: "Bela Vista", city: "São Paulo", state: "SP" },
      ...{ requestKey: randomUUID(), items, payment: "card" },
      ...{ delivery: pickup ? "pickup" : "carrier", shippingId: pickup ? "" : option.id },
      expected: { itemsCents: size.priceCents, shippingCents: pickup ? 0 : option.priceCents },
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  const access: OrderAccess = await response.json();
  const paid = await request.post(`/api/orders/${access.number}/card`, {
    headers: { ...headers, "x-order-key": access.key },
    data: { token: "simulated-approved", method: "visa", type: "credit_card", installments: 1 },
  });
  expect(await paid.json()).toMatchObject({ status: "paid" });
  return access;
}

const dialog = () => page.getByRole("dialog");
const button = (name: string) => dialog().getByRole("button", { name, exact: true });
const column = (name: string) => page.getByRole("region", { name, exact: true });
const cardOf = (name: string, where = page.locator("main")) => where.locator("article").filter({ hasText: name });
const wide = { width: 1280, height: 850 };
const phone = { width: 390, height: 800 };

/** Nothing scrolls sideways, on a phone and on a computer. */
async function fits() {
  for (const size of [phone, wide]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
}

async function open({ number }: OrderAccess) {
  await page.goto(`/admin/pedidos/${number}`);
  await expect(dialog()).toContainText(`Pedido ${number}`);
}

/** One of the lines of "Mover para…". */
async function move(name: RegExp) {
  await button("Mover para…").click();
  await page.getByRole("menuitem", { name }).click();
}

async function customerSees({ number, key }: OrderAccess, title: string) {
  const site = await page.context().newPage();
  await site.goto(`/pedidos/${number}#${key}`);
  await expect(site.getByRole("heading", { level: 1 })).toHaveText(title);
  return site;
}

test("the team follows an order over the board, from the payment to the delivery, and the customer sees it", async ({ request }) => {
  const access = await buy(request, "Ângela Conceição");
  await page.setViewportSize(wide);
  await page.goto("/admin");
  await page.getByRole("link", { name: /esperam? por vocês/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedidos");
  await fits();

  const paid = cardOf("Ângela Conceição", column("A preparar"));
  await expect(paid).toContainText("(48) 93618-2576");
  await paid.getByRole("button", { name: "Preparar" }).click();
  await expect(page.getByText("Pedido em preparo.")).toBeVisible();
  await (await customerSees(access, "Em preparo")).close();
  const preparing = cardOf("Ângela Conceição", column("Em preparo"));
  await preparing.getByRole("button", { name: "Enviar" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/pedidos/${access.number}$`));
  await expect(dialog()).toContainText("529.982.247-25");
  await fits();

  await dialog().getByRole("switch", { name: /Nota fiscal emitida/ }).click();
  await expect(dialog()).toContainText("Nota marcada como emitida");
  await dialog().getByRole("radio", { name: "Já enviei por fora" }).check();
  await dialog().getByLabel("Código de rastreio").fill("AB/1");
  await button("Marcar como enviado").click();
  await expect(dialog().getByText("Use só letras, números")).toBeVisible();
  await dialog().getByRole("textbox", { name: "Transportadora" }).fill("Jadlog");
  await dialog().getByLabel("Código de rastreio").fill("aa123456789br");
  await button("Marcar como enviado").click();
  // It was opened for that step, so it closes with it.
  await expect(dialog()).toHaveCount(0);
  const sent = cardOf("Ângela Conceição", column("Enviado"));
  const site = await customerSees(access, "Pedido enviado");
  await expect(site.getByText("por Jadlog")).toContainText("AA123456789BR");
  await site.close();

  await sent.getByRole("button", { name: "Já chegou" }).click();
  await button("Sim, já chegou").click();
  await expect(cardOf("Ângela Conceição", column("Concluído"))).toBeVisible();
  await (await customerSees(access, "Pedido entregue")).close();
});

test("a message goes by email, only once it says something, and stays in the history", async ({ request }) => {
  await buy(request, "Dora Lins");
  await page.setViewportSize(wide);
  await page.goto("/admin/pedidos");
  await cardOf("Dora Lins", column("A preparar")).getByRole("button", { name: "Escrever para o cliente" }).click();
  const text = dialog().getByRole("textbox", { name: "Mensagem" });
  await expect(text).toHaveValue(/^Olá, Dora! Sobre o seu pedido \d+ na Romantize:$/);
  await button("Enviar de outro jeito").click();
  await page.getByRole("menuitem", { name: /^Email/ }).click();
  await expect(button("Enviar para ana@example.com")).toBeDisabled();
  await text.fill("Olá, Dora! Qual cor de fita você prefere?");
  // What was typed stays while the board is read again, and in the other way.
  await button("Enviar de outro jeito").click();
  await page.getByRole("menuitem", { name: /^WhatsApp/ }).click();
  await expect(button("Enviar para (48) 93618-2576")).toBeEnabled();
  await button("Enviar de outro jeito").click();
  await page.getByRole("menuitem", { name: /^Email/ }).click();
  await fits();
  await button("Enviar para ana@example.com").click();
  await expect(page.getByText("O email sai em instantes.")).toBeVisible();
  await expect(dialog()).toHaveCount(0);
  await page.getByRole("link", { name: "Dora Lins" }).click();
  await expect(dialog()).toContainText(/Mensagem (saindo|enviada) por email/);
  await dialog().getByRole("button", { name: "Escrever", exact: true }).click();
  await expect(dialog()).toContainText(/Já enviada hoje, \d\d:\d\d, por email/);
});

test("a search finds an order in any state, and stays when its dialog closes", async ({ request }) => {
  const access = await buy(request, "Bárbara Antunes");
  await page.setViewportSize(wide);
  await page.goto("/admin/pedidos");
  await page.getByRole("searchbox").fill("barbara antunes");
  await page.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/view=list&q=barbara/);
  await page.getByRole("link", { name: "Bárbara Antunes" }).click();
  await expect(dialog()).toContainText(`Pedido ${access.number}`);
  await page.keyboard.press("Escape");
  await expect(dialog()).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("barbara antunes");
  await page.goto("/admin/pedidos?view=list&q=%25");
  await expect(page.getByText("Nenhum pedido e nenhuma venda têm este texto.")).toBeVisible();
  await page.goto("/admin/pedidos/999999");
  await expect(dialog().getByText("Isto não existe mais.")).toBeVisible();
  await button("Voltar para os pedidos").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedidos");
});

test("on a phone, a pickup is prepared and handed over with one column at a time", async ({ request }) => {
  const access = await buy(request, "Caio Reis", true);
  await page.setViewportSize(phone);
  await page.goto("/admin/pedidos");
  const tab = (name: RegExp) => page.getByRole("tab", { name });
  const card = cardOf("Caio Reis", page.getByRole("tabpanel"));
  await tab(/^A preparar/).click();
  await card.getByRole("button", { name: "Preparar" }).click();
  await expect(card).toHaveCount(0);
  await tab(/^Em preparo/).click();
  await card.getByRole("button", { name: /^Mais opções/ }).click();
  const menu = page.getByRole("dialog", { name: /Caio Reis/ });
  await expect(menu.getByRole("button", { name: /^Enviado/ })).toBeDisabled();
  await menu.getByRole("button", { name: /^Mover para Concluído/ }).click();
  await button("Já retirou").click();
  await expect(card).toHaveCount(0);
  await tab(/^Concluído/).click();
  await expect(card).toContainText("Retirado em");
  await (await customerSees(access, "Pedido retirado")).close();
});

test("a simulated label is bought only after its price is shown, and can be canceled", async ({ request }) => {
  const access = await buy(request, "Davi Melo");
  await page.setViewportSize(wide);
  await open(access);
  await button("Ir direto para o envio").click();
  await expect(dialog()).toContainText("O cliente pagou");
  await expect(dialog()).toContainText("declaração de conteúdo");
  await fits();
  await dialog().getByRole("button", { name: /^Comprar etiqueta por R\$/ }).click();
  await expect(dialog()).toContainText("não há nada para imprimir");
  await button("Cancelar a etiqueta").click();
  await button("Sim, cancelar a etiqueta").click();
  await expect(dialog().getByRole("button", { name: /^Comprar etiqueta por R\$/ })).toBeVisible({ timeout: 30_000 });
  await expect(dialog()).toContainText("Pediu o cancelamento da etiqueta");

  await dialog().getByRole("switch", { name: /Nota fiscal emitida/ }).click();
  await dialog().getByLabel("Chave da nota fiscal").fill("123");
  await dialog().getByRole("button", { name: /^Comprar etiqueta por R\$/ }).click();
  await expect(dialog().getByText("A chave tem 44 números.")).toBeVisible();
});

test("a customer asks to cancel, and the team keeps the order or returns the money", async ({ request }) => {
  const access = await buy(request, "Elisa Prado");
  await page.setViewportSize(wide);
  await open(access);
  await button("Começar o preparo").click();
  await expect(page.getByText("Pedido em preparo.")).toBeVisible();
  const site = await customerSees(access, "Em preparo");
  await site.setViewportSize({ width: 390, height: 812 });
  const ask = async () => {
    await site.getByRole("button", { name: "Pedir o cancelamento" }).click();
    await site.getByRole("button", { name: "Sim, pedir" }).click();
    await expect(site.getByRole("heading", { level: 1 })).toHaveText("Em cancelamento");
  };
  await ask();
  await page.goto("/admin/pedidos");
  await cardOf("Elisa Prado", column("Cancelamento")).getByRole("button", { name: "Decidir" }).click();
  await dialog().getByRole("radio", { name: "O cliente vai ficar com o pedido" }).check();
  await button("Manter o pedido").click();
  await expect(cardOf("Elisa Prado", column("Em preparo"))).toBeVisible();
  await site.reload();
  await expect(site.getByRole("heading", { level: 1 })).toHaveText("Em preparo");
  await ask();

  await open(access);
  await expect(dialog()).toContainText("O cliente pediu para cancelar hoje");
  await expect(dialog()).toContainText("Isso não pode ser desfeito");
  await fits();
  await dialog().getByRole("button", { name: /^Cancelar e devolver R\$/ }).click();
  await expect(dialog()).toContainText("Pedido cancelado");
  await site.reload();
  await expect(site.getByRole("heading", { level: 1 })).toHaveText("Pedido cancelado");
  await expect(site.getByText(/Dinheiro devolvido: R\$/)).toBeVisible({ timeout: 30_000 });
  await expect(site.getByRole("button", { name: "Pedir o cancelamento" })).toHaveCount(0);
  await site.close();
});

test("the team cancels a sent order, and the customer pays for the delivery and the way back", async ({ request }) => {
  const access = await buy(request, "Fábio Nunes");
  await page.setViewportSize(wide);
  await open(access);
  await button("Cancelamento…").click();
  await dialog().getByRole("radio", { name: "Cancelar agora e devolver" }).check();
  await expect(dialog().getByLabel("Frete da volta")).toHaveCount(0);
  await button("Voltar").click();
  await move(/^Mover para Enviado/);
  await dialog().getByRole("radio", { name: "Já enviei por fora" }).check();
  await button("Marcar como enviado").click();
  await expect(page.getByText("Envio registrado.")).toBeVisible();

  await button("Cancelamento…").click();
  await dialog().getByRole("radio", { name: "Cancelar agora e devolver" }).check();
  const amount = dialog().getByRole("status");
  const paid = await amount.innerText();
  await expect(dialog().getByRole("note")).toHaveCount(0);
  await dialog().getByLabel("Frete da entrega").selectOption("O cliente paga");
  await expect(amount).not.toHaveText(paid);
  await expect(dialog().getByRole("note")).toContainText("a lei manda devolver tudo");
  await dialog().getByLabel("Frete da volta").selectOption("O cliente paga");
  await dialog().getByLabel("Quanto descontar pela volta").fill("20.00");
  await button("Cancelar e devolver").click();
  await expect(dialog().getByText("Use um valor como 20,00")).toBeVisible();
  await dialog().getByLabel("Quanto descontar pela volta").fill("20,00");
  const returned = await amount.innerText();
  await fits();
  await button(`Cancelar e devolver ${returned}`).click();
  await expect(dialog()).toContainText("Descontado, frete da voltaR$ 20");
  await expect(dialog()).toContainText(`Devolvido${returned}`);
  await expect(dialog()).toContainText("frete da entrega por conta do cliente");
  const site = await customerSees(access, "Pedido cancelado");
  await expect(site.getByRole("status")).toContainText(returned);
  await expect(site.getByText("Descontamos do valor pago")).toContainText("frete da volta, R$ 20");
  await site.close();
});

test("a customer who asked by WhatsApp to cancel is recorded, and the order is then being canceled", async ({ request }) => {
  const access = await buy(request, "Gil Tavares");
  await page.setViewportSize(wide);
  await open(access);
  await button("Cancelamento…").click();
  const day = dialog().getByLabel("Dia em que o cliente avisou");
  const today = await day.inputValue();
  await day.fill("2020-01-01");
  await button("Registrar o pedido do cliente").click();
  await expect(dialog().getByText("Use um dia entre o pagamento")).toBeVisible();
  await day.fill(today);
  await fits();
  await button("Registrar o pedido do cliente").click();
  await expect(dialog()).toContainText("O cliente pediu para cancelar hoje");
  await page.goto("/admin/pedidos?view=list&q=gil+tavares");
  await expect(page.getByText("Pediu para cancelar hoje. Não envie")).toBeVisible();
});

/** Takes a card by its middle and leaves it over a column, without letting go. */
async function take(card: ReturnType<typeof cardOf>, to: string) {
  // The column may have more cards than fit.
  await card.scrollIntoViewIfNeeded();
  const from = await card.boundingBox();
  if (!from) throw new Error("no card");
  await page.mouse.move(from.x + from.width / 2, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + 50, { steps: 3 });
  const place = await column(to).boundingBox();
  if (!place) throw new Error(`no column ${to}`);
  await page.mouse.move(place.x + place.width / 2, place.y + 200, { steps: 5 });
}

test("a card is taken to another column, which says what happens there, and a wrong step is undone", async ({ request }) => {
  await buy(request, "Otávio Arrasta");
  await page.setViewportSize(wide);
  await page.goto("/admin/pedidos");
  const name = "Otávio Arrasta";
  const paid = cardOf(name, column("A preparar"));
  const preparing = cardOf(name, column("Em preparo"));
  await expect(paid).toBeVisible();

  await take(paid, "Aguardando cliente");
  await expect(column("Aguardando cliente")).toContainText("Este pedido já foi pago.");
  await expect(column("Em preparo")).toContainText("Começa o preparo na hora.");
  await expect(column("Enviado")).toContainText("Etiqueta ou código de rastreio.");
  await expect(column("Concluído")).toContainText("Só depois de enviado.");
  await expect(column("Cancelamento")).toContainText("Nada é cancelado ao soltar.");
  // Refused, so it goes back, and letting go opens nothing.
  await page.mouse.up();
  await expect(page.getByText("Este pedido já foi pago.")).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/pedidos$/);
  await expect(paid).toBeVisible();

  await take(paid, "Em preparo");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(paid).toBeVisible();

  // Given up over its own place, where letting go would be a click.
  const own = await paid.boundingBox();
  if (!own) throw new Error("no card");
  await page.mouse.move(own.x + 60, own.y + 40);
  await page.mouse.down();
  await page.mouse.move(own.x + 75, own.y + 50, { steps: 3 });
  await expect(column("Cancelamento")).toContainText("Nada é cancelado ao soltar.");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page).toHaveURL(/\/admin\/pedidos$/);

  await take(paid, "Em preparo");
  await page.mouse.up();
  await expect(preparing).toBeVisible();
  await expect(page.getByText("Pedido em preparo.")).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(paid).toBeVisible();

  // Another step asks first, and closing it changes nothing.
  await take(paid, "Enviado");
  await page.mouse.up();
  await expect(button("Mover para…")).toBeVisible();
  await expect(dialog().getByRole("radio", { name: "Já enviei por fora" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog()).toHaveCount(0);
  await expect(paid).toBeVisible();

  // The message can be used while the dialog is open, which stays.
  await paid.getByRole("link", { name }).click();
  await button("Começar o preparo").click();
  await expect(dialog()).toContainText("Agora: preparar o envio");
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(button("Começar o preparo")).toBeVisible();
  await button("Começar o preparo").click();
  await expect(dialog()).toContainText("Agora: preparar o envio");
  await move(/^Voltar para A preparar/);
  await expect(button("Começar o preparo")).toBeVisible();
  await expect(dialog()).toContainText(/preparo desfeito/i);
});

test("a second card can be moved while the first is still being saved", async ({ request }) => {
  await buy(request, "Primeira Lenta");
  await buy(request, "Segunda Rápida");
  await page.setViewportSize(wide);
  await page.goto("/admin/pedidos");
  await page.route("**/api/admin/orders/*/preparing", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
  });
  const names = ["Primeira Lenta", "Segunda Rápida"];
  for (const name of names) {
    await take(cardOf(name, column("A preparar")), "Em preparo");
    await page.mouse.up();
    // At once, long before its answer.
    await expect(cardOf(name, column("Em preparo"))).toBeVisible({ timeout: 600 });
  }
  const moved = async (timeout: number) => {
    for (const name of names) await expect(cardOf(name, column("Em preparo"))).toBeVisible({ timeout });
  };
  await moved(500);
  await expect(page.getByText("Pedido em preparo.")).toHaveCount(2);
  await moved(5000);
  await page.unroute("**/api/admin/orders/*/preparing");
  await page.reload();
  await moved(5000);
});
