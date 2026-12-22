import type { Page } from "@playwright/test";
import { joinTeam, salesSite } from "./team";
import { expect, test } from "./test";

test.use({ baseURL: salesSite, locale: "pt-BR" });
test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await joinTeam(browser, "caio@example.com", salesSite);
});
test.afterAll(() => page.context().close());

interface Received {
  type: string;
  data: Record<string, unknown>;
}

const post = async (path: string, data?: object) => expect((await page.context().request.post(`/testing/crm/${path}`, { data })).status()).toBe(204);
const received = async () => (await (await page.context().request.get("/testing/crm/received")).json()) as Received[];
const fitsScreen = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const dialog = () => page.getByRole("dialog").first();
const field = (name: string) => dialog().getByRole("textbox", { name, exact: true }).or(dialog().getByRole("combobox", { name, exact: true }));
const button = (name: string | RegExp) => dialog().getByRole("button", { name, exact: true });
const card = (name: string) => page.locator("article").filter({ hasText: name, visible: true });

async function openBoard(width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/admin/pedidos");
  if (width < 1024) await page.getByRole("tab", { name: /^Cliente/ }).click();
}

async function openForm(width: number) {
  await openBoard(width);
  await page.getByRole("link", { name: "Novo pedido" }).click();
  await expect(dialog().getByRole("heading", { name: "Novo pedido" })).toBeVisible();
}

async function addCandle() {
  await button("Adicionar vela").click();
  await page.locator("[role=menuitem]:not([data-disabled]), [data-slot=sheet-content] button:enabled").first().click();
}

async function fillCustomer(name: string, whatsapp: string, email: string) {
  await field("WhatsApp").fill(whatsapp);
  await field("Nome").fill(name);
  await field("Email").fill(email);
}

async function fillAddress() {
  await field("CEP").fill("01310100");
  await expect(field("Rua")).toHaveValue("Avenida Paulista");
  await field("Número").fill("1000");
}

for (const [width, name, whatsapp] of [[390, "Olga Nery", "48999990031"], [1280, "Paula Reis", "48999990032"]] as const) {
  test(`a purchase is made with everything that is known, and its link goes, in ${width} px`, async () => {
    await post("sells", {});
    await openForm(width);
    await fillCustomer(name, whatsapp, `${whatsapp}@exemplo.com`);
    await fillAddress();
    await addCandle();
    await button(/^Uma a mais de/).click();
    const ways = dialog().getByRole("combobox", { name: "Envio" });
    await expect(ways).toBeEnabled();
    await ways.selectOption({ index: 1 });
    await expect(field("Frete cobrado")).toHaveValue(/^R\$ /);
    await field("Frete cobrado").fill("30");
    await field("Desconto").fill("10");
    await field("Desconto").blur();
    await expect(field("Desconto")).toHaveValue("R$ 10");
    expect(await fitsScreen()).toBe(true);
    const before = (await received()).length;
    await button("Criar e enviar pelo WhatsApp").click();
    await expect(page.getByText("Venda criada, e o link foi enviado.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card(name)).toContainText("Link enviado hoje");
    const sent = (await received()).slice(before);
    expect(sent.map(({ type }) => type)).toEqual(["sale.requested", "message.requested"]);
    expect(sent[0]?.data).toMatchObject({ contact: { name, whatsapp: `55${whatsapp}` }, discountCents: 1000, shippingCents: 3000, received: false });
    expect(JSON.stringify(sent[0])).not.toContain("Paulista");
  });
}

test("the link of the customer comes filled in", async () => {
  await card("Paula Reis").getByRole("link", { name: "Paula Reis" }).click();
  await expect(dialog()).toContainText("Venda criada no painel");
  const link = await dialog().getByRole("link", { name: "Preencher pelo cliente" }).getAttribute("href");
  await page.goto(link ?? "");
  await expect(page.getByRole("textbox", { name: "CEP" })).toHaveValue("01310-100");
  await expect(page.getByRole("textbox", { name: "Número" })).toHaveValue("1000");
  await expect(page.getByRole("textbox", { name: "Rua" })).toHaveValue("Avenida Paulista");
});

test("a contact that is known fills in the rest, and what is missing is said beside it", async () => {
  await openForm(1280);
  await button("Criar e enviar pelo WhatsApp").click();
  await expect(dialog()).toContainText("Preencha o WhatsApp ou o email.");
  await expect(dialog()).toContainText("Escolha pelo menos uma vela.");
  // The contacts of the CRM come by their own message, which the simulation makes.
  await field("Nome").fill("Fulano");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toContainText("Sair sem salvar?");
  await page.getByRole("button", { name: "Sair sem salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/admin/integracao");
  await page.getByRole("button", { name: "Simular uma venda", exact: true }).click();
  await openForm(1280);
  await field("Nome").pressSequentially("exemplo");
  await page.getByRole("option", { name: /Cliente de exemplo/ }).first().click();
  await expect(field("WhatsApp")).toHaveValue("(48) 99999-0000");
  await expect(page.getByRole("listbox", { name: "Contatos conhecidos" })).toBeHidden();
  await button("Cancelar").click();
  await page.getByRole("button", { name: "Sair sem salvar" }).click();
});

test("one that was received and is whole is a paid order at once", async () => {
  await openForm(1280);
  await fillCustomer("Rosa Lima", "48999990033", "rosa@exemplo.com");
  await field("CPF").fill("52998224725");
  await button("Retirada").click();
  await addCandle();
  await dialog().getByRole("radio", { name: "Já recebi por fora" }).check();
  await expect(dialog()).toContainText("o cliente recebe o email de pedido pago");
  await button("Criar pedido pago").click();
  await expect(page.getByText(/^Pedido \d+ criado, já pago\.$/)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/pedidos\/\d+$/);
  await expect(dialog().getByRole("heading", { name: "Rosa Lima" })).toBeVisible();
});

test("a refusal leaves the form as it was, and silence leaves a card that ends by itself", async () => {
  await openForm(390);
  await fillCustomer("Sara Melo", "48999990034", "");
  await addCandle();
  await post("answer", { status: 422, body: { error: "variant_unknown", message: "O CRM não conhece esta vela." } });
  await button("Criar e enviar pelo WhatsApp").click();
  await expect(dialog()).toContainText("O CRM não conhece esta vela.");
  await expect(field("Nome")).toHaveValue("Sara Melo");
  await post("answer", { status: 500 });
  await button("Criar e enviar pelo WhatsApp").click();
  await expect(page.getByText("O CRM não respondeu ainda.")).toBeVisible();
  await expect(card("Sara Melo")).toContainText("Esperando o CRM");
  expect(await fitsScreen()).toBe(true);
  await post("sells", {});
  await post("later/2");
  await page.reload();
  await page.getByRole("tab", { name: /^Cliente/ }).click();
  await expect(card("Sara Melo")).toContainText("Falta completar");
  await expect(card("Sara Melo")).toHaveCount(1);
});

test("one that was refused later is corrected in the place of the old one", async () => {
  await openForm(1280);
  await fillCustomer("Tina Alves", "48999990035", "");
  await addCandle();
  await post("answer", { status: 503 });
  await button("Criar e enviar pelo WhatsApp").click();
  await expect(card("Tina Alves")).toContainText("Esperando o CRM");
  await post("answer", { status: 422, body: { error: "ambiguous_contact", message: "Mais de um contato tem este número." } });
  await post("later/2");
  await page.reload();
  await expect(card("Tina Alves")).toContainText("O CRM recusou o pedido");
  await expect(card("Tina Alves")).toContainText("Mais de um contato tem este número.");
  await post("sells", {});
  await card("Tina Alves").getByRole("link", { name: "Corrigir" }).click();
  await expect(field("Nome")).toHaveValue("Tina Alves");
  await field("WhatsApp").fill("48999990036");
  await button("Criar de outro jeito").click();
  await page.getByRole("menuitem", { name: "Só criar" }).click();
  await expect(page.getByText("Venda criada.")).toBeVisible();
  await expect(card("Tina Alves")).toHaveCount(1);
  await expect(card("Tina Alves")).toContainText("(48) 99999-0036");
});

test("a sale is changed, and then given up", async () => {
  await openBoard(1280);
  await card("Tina Alves").getByRole("button", { name: /^Mais opções/ }).click();
  await page.getByRole("menuitem", { name: /Editar venda/ }).click();
  await expect(dialog().getByRole("heading", { name: "Editar venda" })).toBeVisible();
  await expect(field("Nome")).toHaveAttribute("readonly", "");
  await expect(dialog().getByRole("heading", { name: "Pagamento" })).toHaveCount(0);
  await field("Desconto").fill("5");
  await button("Salvar").click();
  await expect(page.getByText("Venda salva.")).toBeVisible();
  await card("Tina Alves").getByRole("link", { name: "Tina Alves" }).click();
  await expect(dialog()).toContainText("− R$ 5");
  await expect(dialog()).toContainText("Venda mudada no painel");
  await button("O cliente desistiu…").click();
  await expect(dialog()).toContainText("Só por lá ela é aberta de novo.");
  await button("Marcar como perdida").click();
  await expect(page.getByText("O CRM marcou a venda como perdida.")).toBeVisible();
  await expect(card("Tina Alves")).toContainText("Saindo do quadro: perdida no CRM");
});

test("when the CRM has another contact nothing goes, until somebody says who it is", async () => {
  await post("sells", { contact: { id: "ct_1", name: "Vera Dias", whatsapp: "5548999990099", email: "vera@exemplo.com", conversationUrl: null } });
  await openForm(390);
  await fillCustomer("Uma Costa", "48999990037", "");
  await fillAddress();
  await addCandle();
  const before = (await received()).length;
  await button("Criar e enviar pelo WhatsApp").click();
  await expect(dialog()).toContainText("O CRM tem outro contato");
  await expect(dialog()).toContainText("Uma Costa, (48) 99999-0037");
  expect((await received()).length - before).toBe(1);
  expect(await fitsScreen()).toBe(true);
  await button("É outra pessoa").click();
  await expect(dialog().getByRole("button", { name: "Enviar para (48) 99999-0099" })).toBeVisible();
});
