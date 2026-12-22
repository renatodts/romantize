import type { Page } from "@playwright/test";
import { joinTeam, teamSite } from "./team";
import { expect, test } from "./test";

test.use({ baseURL: teamSite, locale: "pt-BR" });
test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await joinTeam(browser, "caio@example.com");
});
test.afterAll(() => page.context().close());

const fitsScreen = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const button = (name: string) => page.getByRole("button", { name, exact: true });

const sale = () => page.locator("article").filter({ hasText: "Cliente de exemplo", visible: true }).first();

async function simulate() {
  await page.goto("/admin/integracao");
  await button("Simular uma venda").click();
  await expect(page).toHaveURL(/\/admin\/pedidos\?show=crm$/);
  // The phone opens at the first column with something to do.
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("tab", { name: /^Cliente/ }).click();
  await expect(sale()).toBeVisible();
}

for (const width of [390, 1280]) {
  test(`the pages of the integration fit in ${width} px, and tell what happened`, async () => {
    await page.setViewportSize({ width, height: 844 });
    await simulate();
    expect(await fitsScreen()).toBe(true);
    await expect(sale().getByRole("button", { name: "Enviar link" })).toBeVisible();
    await page.goto("/admin/integracao");
    await expect(page.getByText("Simulado, porque falta o endereço")).toBeVisible();
    await expect(page.getByText(/^Venda ganha simulada-/).first()).toBeVisible();
    expect(await fitsScreen()).toBe(true);
    await page.getByRole("searchbox").fill("exemplo");
    await page.getByRole("searchbox").press("Enter");
    await expect(page).toHaveURL(/q=exemplo/);
    await expect(page.getByText("+55 48 99999-0000").first()).toBeVisible();
    await page.getByRole("searchbox").fill("ninguem com este nome");
    await page.getByRole("searchbox").press("Enter");
    await expect(page.getByText("Nenhum contato tem este texto.")).toBeVisible();
  });
}

test("the link of a sale goes by WhatsApp with the text that the team wrote, and is taken back when it was not sent", async () => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.context().route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "WhatsApp" }));
  await simulate();
  await sale().getByRole("button", { name: "Enviar link" }).click();
  const dialog = page.getByRole("dialog");
  const text = dialog.getByRole("textbox", { name: "Mensagem" });
  await expect(text).toHaveValue(/^Olá, Cliente! Aqui está a sua compra/);
  await text.fill("Oi! Segue o link:");
  const popup = page.waitForEvent("popup");
  await dialog.getByRole("button", { name: "Enviar para (48) 99999-0000" }).click();
  const chat = await popup;
  await chat.waitForURL(/wa\.me\/5548999990000\?text=Oi!%20Segue%20o%20link%3A%0Ahttp.*venda/);
  await chat.close();
  // It was opened from the card, so the board comes back, and tells it.
  await expect(dialog).toBeHidden();
  await expect(sale()).toContainText("Link enviado hoje");
  await page.getByRole("button", { name: "Não enviei" }).click();
  await expect(sale()).toContainText("Falta completar");
});

test("the team marks a sale as paid, completes it, cancels the order and gives the money back", async () => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await simulate();
  await sale().getByRole("link", { name: "Cliente de exemplo" }).click();
  const dialog = page.getByRole("dialog");
  await expect(page).toHaveURL(/\/admin\/pedidos\/venda\//);
  await dialog.getByRole("button", { name: /^Já recebi/ }).click();
  await expect(dialog).toContainText("O dinheiro já entrou?");
  await dialog.getByRole("button", { name: /^Já recebi/ }).click();
  await expect(page.getByText("Pagamento registrado.")).toBeVisible();

  const opened = page.url();
  const link = await dialog.getByRole("link", { name: "Preencher pelo cliente" }).getAttribute("href");
  await page.goto(link ?? "");
  const field = (name: string) => page.getByRole("textbox", { name });
  await field("Email").fill("ana@example.com");
  await field("CPF").fill("52998224725");
  await page.getByRole("radio", { name: /Retirar/ }).check();
  await page.getByRole("button", { name: "Confirmar o pedido" }).click();
  await expect(page).toHaveURL(/\/pedidos\/\d+#/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado");

  // The address of the sale is in emails, and its order is what goes on.
  await page.goto(opened);
  await expect(page).toHaveURL(/\/admin\/pedidos\/\d+/);
  await expect(dialog).toContainText("Recebido fora da loja");
  await dialog.getByRole("button", { name: "Cancelamento…" }).click();
  await dialog.getByRole("radio", { name: "Cancelar agora e devolver" }).check();
  await expect(dialog).toContainText("quem devolve são vocês");
  await dialog.getByRole("button", { name: "Cancelar pedido", exact: true }).click();
  await expect(dialog).toContainText("Falta devolver");
  await dialog.getByRole("button", { name: "Já devolvi o dinheiro" }).click();
  await expect(dialog).toContainText("de volta.");
  await expect(dialog).not.toContainText("Falta devolver");
});

test("the old page of the sales leads to the board", async () => {
  await page.goto("/admin/vendas?show=ordered");
  await expect(page).toHaveURL(/\/admin\/pedidos\?show=crm$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pedidos");
});
