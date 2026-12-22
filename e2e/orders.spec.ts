import { randomUUID } from "node:crypto";
import type { OrderAccess } from "@romantize/core";
import type { APIRequestContext, Page } from "@playwright/test";
import { totp } from "../apps/api/src/totp.testing";
import { expect, test } from "./test";

const base = "http://localhost:4179";
const [email, password] = ["bia@example.com", "uma senha longa"];

test.use({ baseURL: base, locale: "pt-BR" });
// One member of the team, whose session every test uses.
test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: base,
    locale: "pt-BR",
    extraHTTPHeaders: { "x-forwarded-for": "team" },
  });
  await context.route(/googletagmanager\.com/, (route) => route.abort());
  await context.addInitScript(() => localStorage.setItem("romantize-cookies", "no"));
  page = await context.newPage();
  const send = async (path: string, data: object) => {
    const response = await context.request.post(`/api${path}`, { data, headers: { origin: base } });
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const token = (await (await context.request.post(`/testing/invite/${email}`)).text()).split("#")[1];
  await send("/staff-invite", { token, name: "Bia", password });
  await send("/auth/sign-in/email", { email, password });
  const { totpURI } = await send("/auth/two-factor/enable", { password });
  await send("/auth/two-factor/verify-totp", { code: totp(new URL(totpURI).searchParams.get("secret") ?? "") });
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

const button = (name: string) => page.getByRole("button", { name, exact: true });
const part = (name: string) => page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name, exact: true }) });

async function fits() {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
}

async function customerSees({ number, key }: OrderAccess, title: string) {
  const site = await page.context().newPage();
  await site.goto(`/pedidos/${number}#${key}`);
  await expect(site.getByRole("heading", { level: 1 })).toHaveText(title);
  return site;
}

test("the team finds an order, marks the invoice and sends it by hand, and the customer follows", async ({ request }) => {
  const access = await buy(request, "Ângela Conceição");
  await page.goto("/admin");
  await page.getByRole("link", { name: /esperam? por vocês/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedidos");
  await fits();
  await page.getByRole("searchbox").fill("angela conceicao");
  await page.getByRole("searchbox").press("Enter");
  await page.getByRole("link", { name: /Ângela Conceição/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Pedido ${access.number}`);
  await expect(part("Cliente")).toContainText("529.982.247-25");
  await fits();

  await page.getByRole("switch", { name: "Nota emitida" }).click();
  await expect(part("Histórico")).toContainText("nota marcada como emitida");
  await button("Começar o preparo").click();
  await expect(page.getByText("Pedido em preparo.")).toBeVisible();
  await (await customerSees(access, "Em preparo")).close();

  await button("Marcar como enviado").click();
  await page.getByLabel("Código de rastreio").fill("AB/1");
  await button("Salvar envio").click();
  await expect(page.getByText("Use só letras, números")).toBeVisible();
  await page.getByLabel("Transportadora").fill("Jadlog");
  await page.getByLabel("Código de rastreio").fill("aa123456789br");
  await button("Salvar envio").click();
  await expect(part("Preparo e envio")).toContainText("AA123456789BR");
  const site = await customerSees(access, "Pedido enviado");
  await expect(site.getByText("por Jadlog")).toContainText("AA123456789BR");
  await site.close();

  await button("Marcar como entregue").click();
  await button("Sim, foi entregue").click();
  await expect(button("Ainda não foi entregue")).toBeVisible();
  await (await customerSees(access, "Pedido entregue")).close();
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(page.getByRole("searchbox")).toHaveValue("angela conceicao");
});

test("a pickup is handed over, and an order that does not exist says so", async ({ request }) => {
  const access = await buy(request, "Caio Reis", true);
  await page.goto(`/admin/pedidos/${access.number}`);
  await expect(button("Marcar como enviado")).toHaveCount(0);
  await button("Marcar como retirado").click();
  await button("Sim, foi retirado").click();
  await (await customerSees(access, "Pedido retirado")).close();
  await page.goto("/admin/pedidos/999999");
  await expect(page.getByText("Isto não existe mais.")).toBeVisible();
  await page.goto("/admin/pedidos?q=%25");
  await expect(page.getByText("Nenhum pedido tem este texto.")).toBeVisible();
});

test("a simulated label is bought only after its price is shown, and can be canceled", async ({ request }) => {
  const access = await buy(request, "Davi Melo");
  await page.goto(`/admin/pedidos/${access.number}`);
  await button("Etiqueta").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("O cliente pagou pelo envio");
  await expect(dialog).toContainText("declaração de conteúdo");
  await fits();
  await button("Comprar etiqueta").click();
  await expect(part("Preparo e envio")).toContainText("Pronta (simulada)");
  await expect(page.getByText("não há nada para imprimir")).toBeVisible();
  await fits();
  await button("Cancelar etiqueta").click();
  await button("Sim, cancelar a etiqueta").click();
  await expect(button("Etiqueta")).toBeVisible();
  await expect(part("Histórico")).toContainText("pediu o cancelamento da etiqueta");

  await page.getByRole("switch", { name: "Nota emitida" }).click();
  await expect(part("Histórico")).toContainText("nota marcada como emitida");
  await button("Etiqueta").click();
  await page.getByLabel("Chave da nota fiscal").fill("123");
  await button("Comprar etiqueta").click();
  await expect(page.getByText("A chave tem 44 números.")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a customer gives up after the preparation started, and the team returns the money", async ({ request }) => {
  const access = await buy(request, "Elisa Prado");
  const site = await customerSees(access, "Pagamento confirmado");
  await expect(site.getByRole("button", { name: "Cancelar e receber o dinheiro de volta" })).toBeVisible();
  await page.goto(`/admin/pedidos/${access.number}`);
  await button("Começar o preparo").click();
  await expect(page.getByText("Pedido em preparo.")).toBeVisible();

  // The customer's page is older than the change.
  await site.setViewportSize({ width: 390, height: 812 });
  await site.getByRole("button", { name: "Cancelar e receber o dinheiro de volta" }).click();
  await site.getByRole("button", { name: "Sim, cancelar" }).click();
  await expect(site.getByRole("alert")).toContainText("não pode mais ser cancelado sozinho");
  await site.getByRole("button", { name: "Desistir da compra" }).click();
  await site.getByRole("button", { name: "Sim, desistir" }).click();
  await expect(site.getByText("Você desistiu desta compra")).toBeVisible();
  expect(await site.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.reload();
  await expect(page.getByText("Em cancelamento: o cliente pediu em")).toBeVisible();
  await button("O cliente vai ficar com o pedido").click();
  await button("Sim, vai ficar").click();
  await expect(page.getByText("Em cancelamento: o cliente pediu em")).toHaveCount(0);
  await site.reload();
  await site.getByRole("button", { name: "Desistir da compra" }).click();
  await site.getByRole("button", { name: "Sim, desistir" }).click();
  await expect(site.getByText("Você desistiu desta compra")).toBeVisible();

  await page.reload();
  await button("Cancelar e devolver o dinheiro").click();
  await expect(page.getByRole("dialog")).toContainText("Isso não pode ser desfeito");
  await fits();
  await page.getByRole("button", { name: /^Cancelar e devolver R\$/ }).click();
  await expect(part("Velas e valores")).toContainText("Devolvido");
  await site.reload();
  await expect(site.getByRole("heading", { level: 1 })).toHaveText("Pedido cancelado");
  await site.close();
});

test("the team cancels a sent order, and the customer pays for the delivery and the way back", async ({ request }) => {
  const access = await buy(request, "Fábio Nunes");
  await page.goto(`/admin/pedidos/${access.number}`);
  await button("Cancelar e devolver o dinheiro").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("group", { name: "Frete da volta" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Marcar como enviado").click();
  await button("Salvar envio").click();
  await expect(page.getByText("Envio registrado.")).toBeVisible();

  await button("Cancelar e devolver o dinheiro").click();
  const amount = dialog.getByRole("status");
  const paid = await amount.innerText();
  await expect(dialog.getByRole("note")).toHaveCount(0);
  await dialog.getByRole("group", { name: "Frete da entrega" }).getByLabel("O cliente paga").check();
  await expect(amount).not.toHaveText(paid);
  await expect(dialog.getByRole("note")).toContainText("a lei manda devolver tudo");
  await dialog.getByRole("group", { name: "Frete da volta" }).getByLabel("O cliente paga").check();
  await dialog.getByLabel("Quanto descontar pela volta").fill("20.00");
  await button("Cancelar e devolver").click();
  await expect(dialog.getByText("Use um valor como 20,00")).toBeVisible();
  await dialog.getByLabel("Quanto descontar pela volta").fill("20,00");
  const returned = await amount.innerText();
  await fits();
  await button(`Cancelar e devolver ${returned}`).click();
  const values = part("Velas e valores");
  await expect(values).toContainText("Frete da volta, pago pelo clienteR$ 20");
  await expect(values).toContainText(`Devolvido${returned}`);
  await expect(part("Histórico")).toContainText("frete da entrega por conta do cliente");
  await fits();
  const site = await customerSees(access, "Pedido cancelado");
  await expect(site.getByRole("status")).toContainText(returned);
  await expect(site.getByText("Descontamos do valor pago")).toContainText("frete da volta, R$ 20");
  await site.close();
});

test("a customer who asked by WhatsApp to cancel is recorded, and the order is then being canceled", async ({ request }) => {
  const access = await buy(request, "Gil Tavares");
  await page.goto(`/admin/pedidos/${access.number}`);
  await button("O cliente pediu para cancelar").click();
  const day = page.getByLabel("Dia em que o cliente avisou");
  const today = await day.inputValue();
  await day.fill("2020-01-01");
  await button("Registrar").click();
  await expect(page.getByText("Use um dia entre o pagamento")).toBeVisible();
  await day.fill(today);
  await fits();
  await button("Registrar").click();
  await expect(page.getByText("Em cancelamento: o cliente pediu em")).toBeVisible();
  await expect(button("O cliente pediu para cancelar")).toHaveCount(0);
  await page.goto("/admin/pedidos?q=gil+tavares");
  await expect(page.getByRole("link", { name: /Gil Tavares/ })).toContainText("Em cancelamento");
});
