import type { Page } from "@playwright/test";
import { expect, test } from "./test";

test.use({ baseURL: "http://localhost:4179", locale: "pt-BR" });

// Each test is a visitor of its own, because the accounts of one address are limited.
test.beforeEach(({ context }, { line }) => context.setExtraHTTPHeaders({ "x-forwarded-for": `customer-${line}` }));

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const title = (page: Page) => page.getByRole("heading", { level: 1 });
const fitsScreen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const password = "uma senha longa";

async function join(page: Page, email: string) {
  await page.goto("/conta/criar");
  await field(page, "Nome completo").fill("Ana Souza");
  await field(page, "Email").fill(email);
  await field(page, "Senha").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(title(page)).toHaveText("Seus pedidos");
}

async function openCheckout(page: Page, slug = "calma") {
  await page.goto(`/velas/${slug}`);
  await page.getByRole("button", { name: "Adicionar" }).first().click();
  await page.getByRole("dialog", { name: "Sua sacola" }).getByRole("link", { name: "Finalizar compra" }).click();
  await expect(title(page)).toHaveText("Sua compra");
}

async function fillRest(page: Page) {
  await field(page, "WhatsApp").fill("48936182576");
  await field(page, "CPF").fill("52998224725");
  await field(page, "CEP").fill("01310100");
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await field(page, "Número").fill("1000");
  await page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio").first().check();
}

async function pay(page: Page) {
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(title(page)).toHaveText("Falta só o pagamento");
}

test("creates an account, buys with it, and finds the order there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  await page.getByRole("link", { name: "Minha conta" }).click();
  await expect(title(page)).toHaveText("Entrar");
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(title(page)).toHaveText("Criar conta");
  await join(page, "compra@example.com");
  await expect(page.getByText("Você ainda não tem pedidos nesta conta.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver as velas" })).toHaveAttribute("href", "/velas");
  expect(await fitsScreen(page)).toBe(true);

  await openCheckout(page);
  await expect(page.getByText("Comprando com a conta de Ana Souza, compra@example.com.")).toBeVisible();
  await expect(field(page, "Nome completo")).toHaveValue("Ana Souza");
  await expect(field(page, "Email")).toHaveValue("compra@example.com");
  await expect(field(page, "Email")).not.toBeEditable();
  expect(await fitsScreen(page)).toBe(true);
  await fillRest(page);
  await pay(page);
  const url = page.url();

  await page.getByRole("link", { name: "Todos os seus pedidos" }).click();
  const order = page.getByRole("region", { name: "Pedidos" }).getByRole("link");
  await expect(order).toHaveCount(1);
  await expect(order).toContainText("1 × Calma, 170 g");
  await expect(order).toContainText("Aguardando pagamento");
  expect(await fitsScreen(page)).toBe(true);
  await order.click();
  await expect(page).toHaveURL(url);
  await expect(title(page)).toHaveText("Falta só o pagamento");
});

test("signs out and in again, and a wrong password says so", async ({ page }) => {
  await join(page, "volta@example.com");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(title(page)).toHaveText("Entrar");
  await page.goto("/conta");
  await expect(title(page)).toHaveText("Entrar");
  await field(page, "Email").fill("volta@example.com");
  await field(page, "Senha").fill("senha errada");
  await field(page, "Senha").press("Enter");
  await expect(page.getByRole("alert")).toHaveText("O email ou a senha não estão certos.");
  await expect(page.getByRole("alert")).toBeFocused();
  await field(page, "Senha").fill(password);
  await field(page, "Senha").press("Enter");
  await expect(title(page)).toHaveText("Seus pedidos");
  // Whoever is in has nothing to do there.
  await page.goto("/conta/entrar");
  await expect(title(page)).toHaveText("Seus pedidos");
});

test("an email that has an account is told so, and a wrong field gets the focus", async ({ page }) => {
  await join(page, "repetida@example.com");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(title(page)).toHaveText("Entrar");
  await page.getByRole("link", { name: "Criar conta" }).click();
  await field(page, "Nome completo").fill("Ana");
  await field(page, "Email").fill("Repetida@example.com");
  await field(page, "Senha").fill("curta");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(field(page, "Senha")).toBeFocused();
  await expect(field(page, "Senha")).toHaveAccessibleDescription("Use pelo menos 8 caracteres.");
  await field(page, "Senha").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("alert")).toContainText("Este email já tem uma conta.");
  await expect(page.getByRole("alert").getByRole("link", { name: "Entrar" })).toBeVisible();
});

test("signs in from the purchase and comes back to it", async ({ page }) => {
  await join(page, "caminho@example.com");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(title(page)).toHaveText("Entrar");
  await openCheckout(page);
  await page.getByRole("main").getByRole("link", { name: "Entrar" }).click();
  await field(page, "Email").fill("caminho@example.com");
  await field(page, "Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Comprando com a conta de Ana Souza")).toBeVisible();
});

test("someone else on the same computer buys without the account that was left open", async ({ page }) => {
  await join(page, "deixada@example.com");
  await openCheckout(page);
  await page.getByRole("button", { name: "Comprar sem esta conta" }).click();
  await expect(field(page, "Nome completo")).toHaveValue("");
  await field(page, "Nome completo").fill("Bia Lima");
  await field(page, "Email").fill("bia@example.com");
  await fillRest(page);
  await pay(page);
  await page.goto("/conta");
  await expect(page.getByText("Você ainda não tem pedidos nesta conta.")).toBeVisible();
});

test("a session that ended in the middle of the purchase is told, and the purchase goes on", async ({ page }) => {
  await join(page, "sessao@example.com");
  await openCheckout(page);
  await expect(page.getByText("Comprando com a conta de Ana Souza")).toBeVisible();
  await fillRest(page);
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toContainText("A conta que estava aberta mudou.");
  await expect(field(page, "Email")).toHaveValue("sessao@example.com");
  await expect(field(page, "Email")).toBeEditable();
  await pay(page);
});

test("the purchase works when the account cannot be read", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ status: 500, body: "" }));
  await openCheckout(page);
  await field(page, "Nome completo").fill("Ana Souza");
  await field(page, "Email").fill("ana@example.com");
  await fillRest(page);
  await pay(page);
});

test("says what to do when there is no answer", async ({ page }) => {
  await join(page, "queda@example.com");
  let down = true;
  await page.route("**/api/account/orders", (route) => (down ? route.abort() : route.continue()));
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Os pedidos não carregaram.");
  down = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByText("Você ainda não tem pedidos nesta conta.")).toBeVisible();
});

/** Opens the link of the last email written to someone. */
async function openLink(page: Page, email: string) {
  const link = await page.request.get(`http://localhost:4179/testing/link/${email}`);
  // Away first: only the part after "#" may change, and that opens no page.
  await page.goto("about:blank");
  await page.goto(await link.text());
}

test("confirms the email by its link, also from a browser that is signed out", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await openCheckout(page);
  await field(page, "Nome completo").fill("Ana Souza");
  await field(page, "Email").fill("confirma@example.com");
  await fillRest(page);
  await pay(page);
  await join(page, "confirma@example.com");
  const notice = page.getByRole("region", { name: "Confirme o seu email" });
  await expect(notice).toContainText("os emails só chegam à equipe");
  await expect(page.getByText("Você ainda não tem pedidos nesta conta.")).toBeVisible();
  await notice.getByRole("button", { name: "Enviar outro link" }).click();
  await expect(notice.getByRole("status")).toContainText("Enviamos outro link para confirma@example.com");
  expect(await fitsScreen(page)).toBe(true);

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(title(page)).toHaveText("Entrar");
  await openLink(page, "confirma@example.com");
  await expect(page.getByText("Entre na conta para confirmar")).toBeVisible();
  await field(page, "Email").fill("confirma@example.com");
  await field(page, "Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(title(page)).toHaveText("Email confirmado");
  await page.reload();
  await expect(title(page)).toHaveText("Email confirmado");
  // Another link does not become good because this account is confirmed.
  const url = page.url();
  await page.goto("about:blank");
  await page.goto("/conta/confirmar#de-outra-conta");
  await expect(page.getByRole("alert")).toContainText("Este link não vale mais, ou é de outra conta.");
  await expect(page.getByRole("button", { name: "Entrar com outra conta" })).toBeVisible();
  await page.goto("about:blank");
  await page.goto(url);
  await page.getByRole("link", { name: "Ver os seus pedidos" }).click();
  await expect(page.getByRole("region", { name: "Pedidos" }).getByRole("link")).toHaveCount(1);
  await expect(notice).toHaveCount(0);
});

test("a confirmation link that does not work offers another", async ({ page }) => {
  await join(page, "velho@example.com");
  await page.goto("/conta/confirmar#inventado");
  await expect(page.getByRole("alert")).toContainText("Este link não vale mais, ou é de outra conta.");
  await page.getByRole("button", { name: "Enviar outro link" }).click();
  await expect(page.getByRole("status")).toContainText("Enviamos outro link");
  await page.getByRole("button", { name: "Entrar com outra conta" }).click();
  await expect(page.getByText("Entre na conta para confirmar")).toBeVisible();
});

test("makes a new password by the link of the email, once", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await join(page, "esqueci@example.com");
  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByRole("link", { name: "Esqueci a senha" }).click();
  await field(page, "Email").fill("esqueci");
  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(field(page, "Email")).toBeFocused();
  await field(page, "Email").fill("esqueci@example.com");
  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(page.getByRole("status")).toContainText("Se esqueci@example.com tiver uma conta");
  await expect(page.getByText("os emails só chegam à equipe")).toBeVisible();

  await openLink(page, "esqueci@example.com");
  const url = page.url();
  await expect(page.getByText("os dados guardados serão apagados")).toBeVisible();
  await field(page, "Nova senha").fill("outra senha longa");
  expect(await fitsScreen(page)).toBe(true);
  await page.getByRole("button", { name: "Guardar a nova senha" }).click();
  await expect(title(page)).toHaveText("Seus pedidos");
  await expect(page.getByRole("region", { name: "Confirme o seu email" })).toHaveCount(0);

  await page.goto("about:blank");
  await page.goto(url);
  await field(page, "Nova senha").fill("mais uma senha");
  await page.getByRole("button", { name: "Guardar a nova senha" }).click();
  await expect(page.getByRole("alert")).toContainText("Este link não vale mais.");
  await page.getByRole("link", { name: "Pedir outro link" }).click();
  await expect(title(page)).toHaveText("Esqueci a senha");
});

const saved = (page: Page) => page.getByRole("region", { name: "Endereços" }).getByRole("listitem");

test("saves data and addresses, and buys with them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await join(page, "dados@example.com");
  await page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Dados" }).click();
  await field(page, "CPF (opcional)").fill("11111111111");
  await field(page, "WhatsApp (opcional)").fill("48936182576");
  await page.getByRole("button", { name: "Guardar os dados" }).click();
  await expect(field(page, "CPF (opcional)")).toBeFocused();
  await field(page, "CPF (opcional)").fill("52998224725");
  await page.getByRole("button", { name: "Guardar os dados" }).click();
  await expect(page.getByRole("status")).toHaveText("Dados guardados.");
  expect(await fitsScreen(page)).toBe(true);
  await page.reload();
  await expect(field(page, "CPF (opcional)")).toHaveValue("529.982.247-25");

  await page.getByRole("navigation", { name: "Conta" }).getByRole("link", { name: "Endereços" }).click();
  await page.getByRole("button", { name: "Adicionar endereço" }).click();
  await expect(field(page, "CEP")).toBeFocused();
  await field(page, "CEP").fill("01310100");
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await page.getByRole("button", { name: "Guardar o endereço" }).click();
  await expect(field(page, "Número")).toBeFocused();
  await field(page, "Número").fill("1000");
  await page.getByRole("button", { name: "Guardar o endereço" }).click();
  await expect(page.getByRole("status")).toHaveText("Endereço guardado.");
  await expect(saved(page)).toContainText(["PrincipalAvenida Paulista, 1000"]);

  // A town with one CEP: its answer has no street, and the saved one is used.
  await page.route("**/api/cep/88650000", (route) =>
    route.fulfill({ json: { street: "", district: "", city: "Urubici", state: "SC" } }),
  );
  await page.getByRole("button", { name: "Adicionar endereço" }).click();
  await field(page, "CEP").fill("88650000");
  await expect(field(page, "Cidade")).toHaveValue("Urubici");
  await field(page, "Rua").fill("Rua da Serra");
  await field(page, "Número").fill("5");
  await field(page, "Bairro").fill("Centro");
  await page.getByRole("button", { name: "Guardar o endereço" }).click();
  await expect(saved(page)).toHaveCount(2);
  await saved(page).filter({ hasText: "Rua da Serra" }).getByRole("button", { name: "Usar como principal" }).click();
  await expect(saved(page).first()).toContainText("Principal");
  await expect(saved(page).first()).toContainText("Rua da Serra");
  expect(await fitsScreen(page)).toBe(true);

  await openCheckout(page);
  await expect(field(page, "WhatsApp")).toHaveValue("48 93618-2576");
  await expect(page.getByRole("radio", { name: /Rua da Serra, 5/ })).toBeChecked();
  await expect(field(page, "Rua")).toHaveCount(0);
  // Nothing in this purchase is new to the account.
  await expect(page.getByLabel("Guardar estes dados na minha conta")).toHaveCount(0);
  expect(await fitsScreen(page)).toBe(true);
  const shipping = page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio");
  await shipping.first().check();
  await page.getByRole("radio", { name: "Outro endereço" }).check();
  await expect(field(page, "CEP")).toHaveValue("");
  await expect(shipping).toHaveCount(0);
  await expect(page.getByLabel("Guardar estes dados na minha conta")).toBeChecked();
  await page.getByRole("radio", { name: /Rua da Serra, 5/ }).check();
  await expect(shipping.first()).not.toBeChecked();
  await shipping.first().check();
  await pay(page);
});

test("the purchase saves its address in the account, and leaves it out without the account", async ({ page }) => {
  await join(page, "guarda@example.com");
  await openCheckout(page);
  await fillRest(page);
  await expect(page.getByLabel("Guardar estes dados na minha conta")).toBeChecked();
  await pay(page);
  await page.goto("/conta/enderecos");
  await expect(saved(page)).toContainText(["PrincipalAvenida Paulista, 1000"]);

  await openCheckout(page, "calma");
  await expect(page.getByRole("radio", { name: /Avenida Paulista, 1000/ })).toBeChecked();
  await page.getByRole("button", { name: "Comprar sem esta conta" }).click();
  for (const name of ["Nome completo", "Email", "WhatsApp", "CPF", "CEP", "Rua", "Número"]) {
    await expect(field(page, name)).toHaveValue("");
  }
  await page.goto("/conta/enderecos");
  await saved(page).getByRole("button", { name: "Remover" }).click();
  await saved(page).getByRole("button", { name: "Sim, remover" }).click();
  await expect(page.getByRole("status")).toBeFocused();
  await expect(saved(page)).toHaveCount(0);
});

test("another account that came in meanwhile brings its own address", async ({ page }) => {
  const add = (number: string) =>
    page.evaluate(async (number) => {
      const address = { cep: "01310-100", street: "Avenida Paulista", number, district: "Bela Vista", city: "São Paulo", state: "SP" };
      const headers = { "content-type": "application/json" };
      await fetch("/api/account/addresses", { method: "POST", headers, body: JSON.stringify(address) });
    }, number);
  await join(page, "segunda@example.com");
  await add("222");
  const second = await page.context().cookies();
  await page.context().clearCookies();
  await join(page, "primeira@example.com");
  await add("111");
  await openCheckout(page);
  await expect(page.getByRole("radio", { name: /Avenida Paulista, 111/ })).toBeChecked();
  await field(page, "WhatsApp").fill("48936182576");
  await field(page, "CPF").fill("52998224725");
  const shipping = page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio");
  await shipping.first().check();
  await page.context().clearCookies();
  await page.context().addCookies(second);
  await page.getByRole("button", { name: "Pagar com Pix" }).click();
  await expect(page.getByRole("alert")).toContainText("A conta que estava aberta mudou.");
  await expect(field(page, "Email")).toHaveValue("segunda@example.com");
  await expect(page.getByRole("radio", { name: /Avenida Paulista, 222/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Avenida Paulista, 111/ })).toHaveCount(0);
  await shipping.first().check();
  await pay(page);
});

test("changes the password, and then erases the account", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  await join(page, "tchau@example.com");
  await page.goto("/conta/dados");
  await field(page, "Senha atual").fill("senha errada");
  await field(page, "Nova senha").fill("outra senha longa");
  await page.getByRole("button", { name: "Trocar a senha" }).click();
  await expect(field(page, "Senha atual")).toBeFocused();
  await expect(field(page, "Senha atual")).toHaveAccessibleDescription("A senha não está certa.");
  await field(page, "Senha atual").fill(password);
  await page.getByRole("button", { name: "Trocar a senha" }).click();
  await expect(page.getByRole("status")).toHaveText("Senha trocada.");
  await page.reload();

  await expect(page.getByText("Os pedidos já feitos continuam conosco")).toBeVisible();
  await page.getByRole("button", { name: "Apagar minha conta" }).click();
  await expect(field(page, "Sua senha")).toBeFocused();
  await page.getByRole("button", { name: "Manter a conta" }).click();
  await expect(page.getByRole("button", { name: "Apagar minha conta" })).toBeFocused();
  await page.keyboard.press("Enter");
  await field(page, "Sua senha").fill(password);
  await page.keyboard.press("Enter");
  await expect(field(page, "Sua senha")).toHaveAccessibleDescription("A senha não está certa.");
  expect(await fitsScreen(page)).toBe(true);
  await field(page, "Sua senha").fill("outra senha longa");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("A sua conta foi apagada.");
  await page.goto("/conta");
  await expect(title(page)).toHaveText("Entrar");
});

test("the pages of the account are private, and the policies describe it", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith("http://localhost:4179/")) outside.push(request.url());
  });
  for (const path of ["", "/entrar", "/criar", "/confirmar", "/recuperar", "/nova-senha", "/dados", "/enderecos"]) {
    const headers = (await page.request.get(`/conta${path}`)).headers();
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["x-robots-tag"]).toContain("noindex");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    await page.goto(`/conta${path}`);
    // Signed out, some of them go on to another page.
    await page.waitForLoadState("networkidle");
  }
  expect(outside).toEqual([]);
  await page.goto("/privacidade");
  await expect(page.getByRole("heading", { name: "Quando você cria uma conta" })).toBeVisible();
  await page.goto("/termos");
  await expect(page.getByRole("heading", { name: "Conta", exact: true })).toBeVisible();
  await page.goto("/ajuda");
  await expect(page.getByText("Preciso criar uma conta?")).toBeVisible();
});

test("without accounts there is no way in, and the pages say so", async ({ page }) => {
  await page.goto("http://localhost:4173/");
  await expect(page.getByRole("link", { name: "Conta", exact: true })).toHaveCount(0);
  const response = await page.goto("http://localhost:4173/conta");
  expect(response?.status()).toBe(404);
  await expect(title(page)).toHaveText("A conta está fora do ar");
});
