import { expect, test } from "./test";

const pages = [
  { path: "/nossa-historia", title: "Nossa história", draft: false },
  { path: "/como-acender", title: "Como acender", draft: false },
  { path: "/ajuda", title: "Ajuda", draft: false },
  { path: "/envio-e-trocas", title: "Envio e trocas", draft: true },
  { path: "/privacidade", title: "Privacidade", draft: true },
  { path: "/termos", title: "Termos", draft: true },
];

for (const { path, title, draft } of pages) {
  test(`the footer leads to ${path}, which has its own metadata`, async ({ page }) => {
    await page.goto("/velas");
    await page.getByRole("contentinfo").getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Romantize`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://romantize.com${path}`);
    await expect(page.getByText("Texto provisório, em revisão.")).toHaveCount(draft ? 1 : 0);
  });

  test(`${path} opens without the API`, async ({ page }) => {
    const response = await page.goto(`http://localhost:4176${path}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);
  });
}

test("the home, the menu and the candle's panels lead to the new pages", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Conhecer: Nossa história" })).toHaveAttribute("href", "/nossa-historia");
  await page.getByRole("button", { name: "Abrir o menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  for (const [name, path] of [
    ["Nossa história", "/nossa-historia"],
    ["Pesquisar", "/busca"],
    ["Ajuda", "/ajuda"],
    ["Como acender", "/como-acender"],
    ["Envio e trocas", "/envio-e-trocas"],
  ] as const) {
    await expect(menu.getByRole("link", { name })).toHaveAttribute("href", path);
  }
  await page.goto("/velas/calma");
  await page.getByRole("button", { name: "Como acender" }).click();
  await page.getByRole("link", { name: "Ver todos os cuidados" }).click();
  await expect(page).toHaveURL("/como-acender");
  await page.goto("/velas/calma");
  await page.getByRole("button", { name: "Envio" }).click();
  await page.getByRole("dialog", { name: "Envio" }).getByRole("link", { name: "Envio e trocas" }).click();
  await expect(page).toHaveURL("/envio-e-trocas");
});

test("a question opens its answer before any script runs", async ({ page }) => {
  await page.route("**/static/*.js", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("link", { name: "Ajuda", exact: true }).first().click();
  const answer = page.getByText("Enviamos para todo o Brasil.").first();
  await expect(answer).toBeHidden();
  await page.getByText("Vocês entregam na minha cidade?").click();
  await expect(answer).toBeVisible();
});

test("without a number to write to, help offers Instagram", async ({ page }) => {
  await page.goto("http://localhost:4176/ajuda");
  await expect(page.getByRole("link", { name: "Falar no Instagram" })).toBeVisible();
});

test("a link and the keyboard stop below the header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/privacidade#cookies");
  const top = async (name: string) =>
    (await page.getByRole("main").getByText(name, { exact: true }).boundingBox())?.y ?? 0;
  await expect.poll(() => top("Medição de visitas e cookies")).toBeGreaterThanOrEqual(56);
  await page.getByRole("main").getByRole("link", { name: "Falar no WhatsApp" }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Aceitar" })).toBeFocused();
  await expect.poll(() => top("Aceitar")).toBeGreaterThanOrEqual(56);
});

test("the policy pages say what the law asks, and mark what is not settled", async ({ page }) => {
  await page.goto("/privacidade");
  for (const name of ["Quem responde pelos dados", "Por que podemos usar os seus dados", "Com quem os dados ficam", "Por quanto tempo guardamos", "Seus direitos"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/^Ainda em definição: por quanto tempo/)).toBeVisible();
  await page.goto("/termos");
  for (const name of ["Quem vende", "Pedidos", "Entrega", "Se a vela tiver um defeito", "Mudanças e lei"]) {
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await page.goto("/envio-e-trocas");
  await expect(page.getByText(/^Ainda em definição: quem paga o frete da volta/)).toBeVisible();
});
