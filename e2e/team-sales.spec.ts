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

async function simulate() {
  await page.goto("/admin/integracao");
  await button("Simular uma venda").click();
  await expect(page).toHaveURL(/\/admin\/vendas$/);
  await expect(page.getByRole("heading", { level: 2, name: "Cliente de exemplo" }).first()).toBeVisible();
}

for (const width of [390, 1280]) {
  test(`the pages of the integration fit in ${width} px, and tell what happened`, async () => {
    await page.setViewportSize({ width, height: 844 });
    await simulate();
    expect(await fitsScreen()).toBe(true);
    const send = page.getByRole("link", { name: "Enviar pelo WhatsApp" }).first();
    await expect(send).toHaveAttribute("href", /wa\.me\/5548999990000\?text=.*venda/);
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

test("the team marks a sale as paid, completes it, cancels the order and gives the money back", async () => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await simulate();
  const sale = page.getByRole("listitem").filter({ hasText: "Cliente de exemplo" }).first();
  await sale.getByRole("button", { name: "Já recebi o pagamento" }).click();
  await button("Sim, já recebi").click();
  await expect(sale).toContainText("Paga por fora");

  const link = await sale.getByRole("link", { name: "Preencher pela equipe" }).getAttribute("href");
  await page.goto(link ?? "");
  const field = (name: string) => page.getByRole("textbox", { name });
  await field("Email").fill("ana@example.com");
  await field("CPF").fill("52998224725");
  await page.getByRole("radio", { name: /Retirar/ }).check();
  await page.getByRole("button", { name: "Confirmar o pedido" }).click();
  await expect(page).toHaveURL(/\/pedidos\/\d+#/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pagamento confirmado");

  await page.goto("/admin/vendas?show=ordered");
  await page.getByRole("link", { name: /^Abrir o pedido/ }).first().click();
  await expect(page.getByText("Recebido fora da loja")).toBeVisible();
  await button("Cancelar pedido").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("quem devolve são vocês");
  await dialog.getByRole("button", { name: "Cancelar pedido" }).click();
  const waits = page.getByText(/^Falta confirmar a devolução de/);
  await expect(waits).toBeVisible();
  await button("Já devolvi o dinheiro").click();
  await button("Sim, já devolvi").click();
  await expect(waits).toBeHidden();
  await expect(page.getByText(/^devolução de .* confirmada/)).toBeVisible();
});
