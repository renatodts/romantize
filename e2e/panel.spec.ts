import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { totp } from "../apps/api/src/totp.testing";
import { expect, test } from "./test";

const base = "http://localhost:4177";
const password = "uma senha longa";
const email = "ana@example.com";

test.use({ baseURL: base });
// One database, and each test starts from what the one before it left.
test.describe.configure({ mode: "serial" });

let page: Page;
let key = "";
let backupCode = "";

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ baseURL: base });
  await context.route(/googletagmanager\.com/, (route) => route.abort());
  page = await context.newPage();
});
test.afterAll(() => page.context().close());

const file = (name: string, buffer: Buffer) => ({ name, mimeType: "image/jpeg", buffer });
const heading = (name: string) => page.getByRole("heading", { name, exact: true });
const save = () => page.getByRole("button", { name: "Salvar", exact: true }).click();
const menu = (name: string) => page.getByRole("navigation", { name: "Painel" }).getByRole("link", { name });

test("an invitation leads to a password, the phone, the recovery codes, and only then the panel", async ({ request }) => {
  const link = await (await request.post(`/testing/invite/${email}`)).text();
  await page.goto(link);
  await page.getByLabel("Seu nome").fill("Ana");
  await page.getByLabel("Senha").fill("curta");
  await page.getByRole("button", { name: "Criar acesso" }).click();
  await expect(page.getByText("Use pelo menos 8 caracteres.")).toBeVisible();
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Criar acesso" }).click();

  await expect(heading("Conecte o celular")).toBeVisible();
  await expect(page.getByRole("img", { name: "Código QR" })).toBeVisible();
  key = (await page.locator("code").innerText()).replace(/\s/g, "");
  await page.getByLabel("Os 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByText("Código incorreto.")).toBeVisible();
  await page.getByLabel("Os 6 números").fill(totp(key));
  await page.getByRole("button", { name: "Confirmar" }).click();

  await expect(heading("Guarde estes códigos")).toBeVisible();
  const codes = page.getByRole("main").getByRole("listitem");
  await expect(codes).toHaveCount(10);
  backupCode = await codes.first().innerText();
  await page.getByRole("button", { name: "Já guardei" }).click();
  await expect(heading("Início")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Empresa Falta: .*CNPJ/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Envio Falta: CEP de origem" })).toBeVisible();

  await page.goto(link);
  await page.getByLabel("Seu nome").fill("Outra pessoa");
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Criar acesso" }).click();
  await expect(page.getByText("Este convite não vale mais.")).toBeVisible();
});

test("signing in asks for the password and then the code or a recovery code", async () => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(heading("Entrar no painel")).toBeVisible();
  await page.goto("/admin/produtos");
  await expect(heading("Entrar no painel")).toBeVisible();

  const enter = async (secret: string) => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Senha").fill(secret);
    await page.getByRole("button", { name: "Continuar" }).click();
  };
  await enter("errada demais");
  await expect(page.getByText("Email ou senha incorretos.")).toBeVisible();
  await enter(password);
  await page.getByLabel("Código").fill("123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Código incorreto.")).toBeVisible();
  await page.getByRole("button", { name: "Estou sem o celular" }).click();
  await page.getByLabel("Código").fill(backupCode);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(heading("Início")).toBeVisible();

  await page.getByRole("button", { name: "Sair" }).click();
  await enter(password);
  await page.getByLabel("Código").fill(totp(key));
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(heading("Início")).toBeVisible();
});

test("a price and a photo saved in the panel are on the candle's page at the next visit", async () => {
  await menu("Produtos").click();
  await page.getByRole("link", { name: "Calma", exact: true }).click();
  const size = page.getByRole("group", { name: "170 g", exact: true });
  await size.getByLabel("Preço (R$)").fill("69.90");
  await size.getByLabel("Peso (g)").fill("410");
  await save();
  await expect(size.getByText("Use um preço como 69,90.")).toBeVisible();
  await size.getByLabel("Preço (R$)").fill("69,90");
  await size.getByLabel("Trocar foto").setInputFiles({
    name: "nota.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("not a photo"),
  });
  await expect(size.getByText("Este arquivo não é uma foto")).toBeVisible();
  await size.getByLabel("Trocar foto").setInputFiles("apps/web/public/assets/doce-170.jpg");
  await expect(size.getByRole("img")).toHaveAttribute("src", /^\/api\/photos\//);
  await save();
  await expect(page.getByText("Salvo. O site já mostra a mudança.")).toBeVisible();

  const site = await page.context().newPage();
  await site.goto("/velas/calma");
  const photo = site.getByRole("article").getByRole("img").first();
  await expect(site.getByText("R$ 69,90", { exact: true })).toBeVisible();
  await expect(photo).toHaveAttribute("src", /^\/api\/photos\//);
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1050);
  await site.close();
});

test("leaving with something typed asks first, and a change made elsewhere is not overwritten", async () => {
  await page.getByLabel("Fragrância").fill("Lavanda");
  await menu("Estoque").click();
  await expect(heading("Sair sem salvar?")).toBeVisible();
  await page.getByRole("button", { name: "Continuar editando" }).click();
  await expect(page.getByLabel("Fragrância")).toHaveValue("Lavanda");

  const other = await page.context().newPage();
  await other.goto(page.url());
  await other.getByLabel("Momento").fill("Descanso");
  await other.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(other.getByText("Salvo. O site")).toBeVisible();
  await other.close();

  await save();
  await expect(page.getByText("Outra pessoa mudou isto")).toBeVisible();
  await expect(page.getByLabel("Fragrância")).toHaveValue("Lavanda");
  await page.getByRole("button", { name: "Descartar o que digitei" }).click();
  await expect(page.getByLabel("Fragrância")).toHaveValue("Lavanda Francesa");
  await expect(page.getByLabel("Momento")).toHaveValue("Descanso");
});

test("a new product goes to the site when it is complete and published", async () => {
  await menu("Produtos").click();
  await page.getByRole("button", { name: "Novo produto" }).click();
  await page.getByLabel("Nome").fill("Pão de Mel");
  await page.getByRole("button", { name: "Criar produto" }).click();
  await expect(heading("Pão de Mel")).toBeVisible();
  await page.getByLabel("Mostrar no site").click();
  await save();
  await expect(page.getByText("Adicione pelo menos um tamanho")).toBeVisible();
  await page.getByRole("button", { name: "Adicionar tamanho" }).click();
  await page.getByLabel("Nome do tamanho").fill("200 g");
  await save();
  await expect(page.getByText("Escolha uma foto.")).toBeVisible();
  await page.getByLabel("Preço (R$)").fill("80");
  await page.getByLabel("Descrição da foto").fill("Vela Pão de Mel.");
  await page.getByLabel("Escolher foto").setInputFiles("apps/web/public/assets/clara-100.jpg");
  await expect(page.getByRole("img", { name: "Vela Pão de Mel." })).toBeVisible();
  await save();
  // The message of an earlier save may still be there, so the site itself says when this one is done.
  await expect(page.getByText("Salvo. O site já mostra a mudança.").first()).toBeVisible();
  const home = async () => (await page.request.get("/")).text();
  await expect.poll(home).toContain("Pão de Mel");
  const html = await home();
  expect(html).toContain("Quatro fragrâncias para desacelerar");
});

test("description, burn time and several photos of a candle reach its page", async () => {
  await menu("Produtos").click();
  await page.getByRole("link", { name: "Belém", exact: true }).click();
  await page.getByLabel("Descrição", { exact: true }).fill("Um vinho quente.\n\nPara a noite.");
  await page.getByLabel("Tempo de queima (horas)").fill("40");
  await page.getByLabel("Adicionar fotos").setInputFiles([
    file("doce.jpg", await readFile("apps/web/public/assets/doce-100.jpg")),
    file("nota.jpg", Buffer.from("not a photo")),
    file("calma.jpg", await readFile("apps/web/public/assets/calma-100.jpg")),
  ]);
  await expect(page.getByText("nota.jpg: Este arquivo não é uma foto")).toBeVisible();
  await expect(page.getByLabel(/^Descrição da foto \d$/)).toHaveCount(2);
  await page.getByLabel("Descrição da foto 1").fill("Vela Belém acesa.");
  await save();
  await expect(page.getByText("Preencha este campo.")).toBeVisible();
  await page.getByLabel("Descrição da foto 2").fill("Vela Belém de perto.");
  await page.getByRole("button", { name: "Subir foto 2" }).click();
  await expect(page.getByLabel("Descrição da foto 1")).toHaveValue("Vela Belém de perto.");
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();

  const site = await page.context().newPage();
  await site.goto("/velas/belem");
  await expect(site.locator(".candle-text p")).toHaveText(["Um vinho quente.", "Para a noite."]);
  const photos = site.locator(".candle-photos img");
  await expect(photos).toHaveCount(3);
  await expect(photos.nth(1)).toHaveAttribute("alt", "Vela Belém de perto.");
  await expect(photos.nth(2)).toHaveAttribute("alt", "Vela Belém acesa.");
  await site.getByRole("button", { name: "Detalhes da vela" }).click();
  await expect(site.getByRole("dialog").getByText("Cerca de 40 horas")).toBeVisible();
  await expect(site.locator('meta[name="description"]')).toHaveAttribute("content", "Um vinho quente. Para a noite.");
  await site.close();
});

test("saving waits for the photos still on their way", async () => {
  await menu("Produtos").click();
  await page.getByRole("link", { name: "Tesouros", exact: true }).click();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/admin/photos", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByLabel("Fragrância").fill("Cedro, mirra");
  await page.getByLabel("Adicionar fotos").setInputFiles("apps/web/public/assets/calma-170.jpg");
  await expect(page.getByText("Espere a foto terminar de subir.")).toBeVisible();
  const button = page.getByRole("button", { name: "Salvar", exact: true });
  await expect(button).toBeDisabled();
  release();
  await expect(button).toBeEnabled();
  await page.unroute("**/api/admin/photos");
  await page.getByLabel("Descrição da foto 1").fill("Vela Tesouros.");
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();
  await expect(page.getByLabel("Descrição da foto 1")).toHaveValue("Vela Tesouros.");
});

test("a new collection takes a candle, its photos and its place on the home", async () => {
  await menu("Coleções e banners").click();
  await page.getByRole("button", { name: "Nova coleção" }).click();
  await page.getByLabel("Nome").fill("natal");
  await page.getByRole("button", { name: "Criar coleção" }).click();
  await expect(page.getByText("Já existe uma coleção com este nome.")).toBeVisible();
  await page.getByLabel("Nome").fill("Dia das Mães");
  await page.getByRole("button", { name: "Criar coleção" }).click();
  await expect(heading("Dia das Mães")).toBeVisible();
  await expect(page.getByText("Endereço no site: /colecoes/dia-das-maes")).toBeVisible();
  await page.getByLabel("Frase depois").fill("para agradecer");
  await expect(page.getByText("“Uma fragrância para agradecer”")).toBeVisible();
  const place = page.getByRole("group", { name: "No computador", exact: true });
  await place.getByLabel("Escolher foto").setInputFiles("apps/web/public/assets/banners/home-velas-wide.jpg");
  await expect(place.getByRole("img")).toHaveAttribute("src", /^\/api\/photos\//);
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();

  await menu("Produtos").click();
  await page.getByRole("link", { name: "Pão de Mel", exact: true }).click();
  await page.getByLabel("Coleção").selectOption("Dia das Mães");
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();
  await menu("Coleções e banners").click();
  await page.getByRole("button", { name: "Subir Dia das Mães" }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 3 })).toHaveText([
    "Pequenos Rituais",
    "Dia das Mães",
    "Natal",
    "Todas as velas",
    "Nossa história",
  ]);
  await expect(page.getByText("Foto provisória")).toHaveCount(0);

  const site = await page.context().newPage();
  await site.goto("/");
  const names = site.getByRole("navigation", { name: "Nesta página" }).getByRole("link");
  await expect(names).toHaveText(["Pequenos Rituais", "Dia das Mães", "Natal", "Todas as velas", "Nossa história"]);
  const section = site.getByRole("region", { name: "Dia das Mães" });
  await expect(section).toContainText("Uma fragrância para agradecer");
  await expect(section.locator("img")).toHaveAttribute("src", /^\/api\/photos\//);
  await section.getByRole("link", { name: "Ver a coleção" }).click();
  await expect(site).toHaveURL("/colecoes/dia-das-maes");
  await expect(site.locator(".banner img")).toHaveAttribute("src", /^\/api\/photos\//);
  await expect(site.getByRole("heading", { name: "Pão de Mel" })).toBeVisible();
  await site.close();
});

test("a fixed section of the home changes its words, and its photo may be removed", async () => {
  await page.getByRole("link", { name: "Nossa história" }).click();
  await page.getByLabel("Título").fill("");
  await save();
  await expect(page.getByText("Preencha este campo.")).toBeVisible();
  await page.getByLabel("Título").fill("A nossa casa");
  for (const shape of ["No computador", "No celular"]) {
    await page.getByRole("group", { name: shape, exact: true }).getByRole("button", { name: "Remover" }).click();
  }
  await save();
  await expect(heading("A nossa casa")).toBeVisible();
  const site = await page.context().newPage();
  await site.goto("/");
  const section = site.getByRole("region", { name: "A nossa casa" });
  await expect(section).toContainText("Criamos pausas.");
  await expect(section.locator("img")).toHaveCount(0);
  await site.close();
});

test("a stock count asks for a reason, and shows who made it", async () => {
  await menu("Estoque").click();
  await page.getByRole("button", { name: "Atualizar Belém, 150 g" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Quantidade agora").fill("24");
  await dialog.getByRole("button", { name: "Salvar quantidade" }).click();
  await expect(dialog.getByText("Escolha o motivo.")).toBeVisible();
  await dialog.getByLabel("Motivo").selectOption("Produção nova");
  await dialog.getByRole("button", { name: "Salvar quantidade" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: "Belém" })).toContainText("24");
  await page.getByRole("button", { name: "Atualizar Belém, 150 g" }).click();
  await expect(dialog.getByText("De 0 para 24 · Produção nova")).toBeVisible();
  await expect(dialog.getByText("Ana,")).toBeVisible();

  // Someone else counts while this dialog is open.
  const products = await (await page.request.get("/api/admin/stock")).json();
  const belem = products.find((product: { name: string }) => product.name === "Belém");
  await page.request.post(`/api/admin/stock/${belem.sizes[0].id}`, {
    headers: { origin: base },
    data: { quantity: "20", expected: 24, reason: "sale" },
  });
  await dialog.getByLabel("Quantidade agora").fill("30");
  await dialog.getByLabel("Motivo").selectOption("Produção nova");
  await dialog.getByRole("button", { name: "Salvar quantidade" }).click();
  await expect(dialog.getByText("A quantidade mudou enquanto você digitava.")).toBeVisible();
  await expect(dialog.getByText("Hoje constam 20 no estoque.")).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a candle without stock control needs no number, and can be counted before it is back on", async () => {
  const control = page.getByLabel("Controlar estoque");
  const open = async () => {
    await menu("Produtos").click();
    await page.getByRole("link", { name: "Tesouros", exact: true }).click();
  };
  await open();
  await expect(control).toBeChecked();
  await control.click();
  await expect(page.getByText("a vela nunca aparece como esgotada")).toBeVisible();
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();
  await page.reload();
  await expect(control).not.toBeChecked();

  await menu("Estoque").click();
  const row = page.getByRole("row", { name: "Tesouros" });
  await expect(row).toContainText("Sem controle");
  await expect(page.getByRole("row", { name: "Belém" })).toContainText("20");
  await row.getByRole("button", { name: "Atualizar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("este número não limita a venda");
  await dialog.getByLabel("Quantidade agora").fill("6");
  await dialog.getByLabel("Motivo").selectOption("Correção da contagem");
  await dialog.getByRole("button", { name: "Salvar quantidade" }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Sem controle");
  await row.getByRole("button", { name: "Atualizar" }).click();
  await dialog.getByRole("link", { name: "abra a vela" }).click();

  await expect(heading("Tesouros")).toBeVisible();
  await control.click();
  await expect(page.getByText("volta a valer a última contagem")).toBeVisible();
  await save();
  await expect(page.getByText("Tudo salvo.")).toBeVisible();
  await expect(page.getByText("volta a valer a última contagem")).toHaveCount(0);
  await menu("Estoque").click();
  await expect(row).toContainText("6");
  await menu("Início").click();
  await expect(page.getByText("controle de estoque desligado")).toBeVisible();
});

test("company data appears in the footer, and every button uses the new number", async () => {
  await menu("Empresa").click();
  await page.getByLabel("Razão social").fill("Romantize Ltda");
  await page.getByLabel("CNPJ").fill("11.222.333/0001-82");
  await page.getByLabel("WhatsApp").fill("(48) 99999-0000");
  await save();
  await expect(page.getByText("Este CNPJ não existe.")).toBeVisible();
  await page.getByLabel("CNPJ").fill("11.222.333/0001-81");
  await page.getByLabel("Cidade").fill("Florianópolis");
  await page.getByLabel("Estado").fill("sc");
  await save();
  await expect(page.getByText("Salvo. O site já mostra a mudança.").first()).toBeVisible();

  const home = await page.context().newPage();
  await home.goto("/");
  const footer = home.getByRole("contentinfo");
  await expect(footer).toContainText("Romantize Ltda · CNPJ 11.222.333/0001-81");
  await expect(footer).toContainText("Florianópolis/SC");
  await expect(footer).toContainText("+55 48 99999-0000");
  const links = await home.locator('a[href*="wa.me"]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
  expect(links).toHaveLength(3); // the menu, the footer and the corner
  for (const link of links) expect(link).toContain("wa.me/5548999990000");
  await home.close();
});

test("shipping is saved, and the first page tells what changed", async () => {
  await menu("Envio").click();
  await page.getByLabel("CEP de origem").fill("88010-000");
  await page.getByLabel("Prazo de preparo").fill("3");
  await page.getByLabel("Oferecer retirada").click();
  await save();
  await expect(page.getByText("Salvo.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("CEP de origem")).toHaveValue("88010-000");
  await expect(page.getByLabel("Oferecer retirada")).toBeChecked();
  await menu("Início").click();
  await expect(page.getByText("retirada em Florianópolis ligada")).toBeVisible();
  await expect(page.getByText("170 g: preço de R$ 65 para R$ 69,90")).toBeVisible();
  await expect(page.getByRole("link", { name: "Envio Falta:" })).toHaveCount(0);
});

test("a page that cannot load says so and tries again", async () => {
  await page.route("**/api/admin/stock", (route) => route.abort());
  await menu("Estoque").click();
  await expect(page.getByText("Sem resposta. Confira a internet")).toBeVisible();
  await page.unroute("**/api/admin/stock");
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(heading("Estoque")).toBeVisible();
});

test("a page whose answer never comes stops waiting", async () => {
  const other = await page.context().newPage();
  await other.clock.install();
  await other.route("**/api/admin/stock", () => {});
  // "Carregando" comes already in the page: the clock only moves after the question was asked.
  const asked = other.waitForRequest("**/api/admin/stock");
  await other.goto("/admin/estoque");
  await expect(other.getByText("Carregando")).toBeVisible();
  await asked;
  await other.clock.fastForward("00:20");
  await expect(other.getByText("Sem resposta. Confira a internet")).toBeVisible();
  await other.close();
});

test("no page of the panel is wider than a phone", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { sizes } = (await (await page.request.get("/api/admin/products")).json())[0];
  expect(sizes.length).toBeGreaterThan(0);
  for (const path of ["", "/produtos", "/vitrine", "/vitrine/colecoes/rituais", "/vitrine/banners/velas", "/estoque", "/envio", "/empresa"]) {
    await page.goto(`/admin${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(390);
  }
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  await menu("Produtos").click();
  await page.getByRole("link", { name: "Calma", exact: true }).click();
  await expect(heading("Calma")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("the panel is protected however its address is written", async ({ request }) => {
  for (const path of ["/Admin/entrar", "/%61dmin/entrar"]) {
    const response = await request.get(`${base}${path}`, { maxRedirects: 0 });
    const html = await response.text();
    expect(response.headers()["content-security-policy"]).toContain("frame-ancestors");
    expect(html).not.toContain("googletagmanager");
  }
});

test("the panel carries no Google tag, and the home carries none of the panel's styles", async ({ request }) => {
  const panel = await request.get("/admin/entrar");
  const html = await panel.text();
  expect(html).not.toContain("googletagmanager");
  const [style] = html.match(/\/static\/[^"]+\.css/) ?? [];
  expect(style).toBeTruthy();
  expect(await (await request.get("/")).text()).not.toContain(style);
  expect(panel.headers()).toMatchObject({ "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" });
  const elsewhere = await request.get("http://localhost:4178/admin/entrar", { maxRedirects: 0 });
  expect(elsewhere.status()).toBe(307);
  expect(elsewhere.headers().location).toBe(`${base}/admin/entrar`);
});
