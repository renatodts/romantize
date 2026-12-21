import { expect, test } from "./test";

test("sends the page, its metadata and the store data in the HTML", async ({ request }) => {
  const response = await request.get("/");
  expect(response.headers()["x-catalog"]).toBe("fresh");
  const html = await response.text();
  expect(html).toContain("Grande Alegria");
  expect(html).toContain("Três fragrâncias, em vidro de 150 g.");
  expect(html).toContain('"telephone":"+5548936182576"');
  expect(html).toContain("<title>Romantize Home · Velas artesanais</title>");
  expect(html).toContain("Não vendemos velas.");
  expect(html).toContain('<link rel="canonical" href="https://romantize.com/"/>');
  expect(html).toContain('"@type":"Store"');
  expect(html.match(/GTM-5RGXKTBG/g)).toHaveLength(1);
});

test("a size changes the photo, the price and the message of its candle only", async ({ page }) => {
  await page.goto("/");
  const card = (name: string) =>
    page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
  const calma = card("Calma");
  const order = calma.getByRole("link", { name: "Pedir no WhatsApp" });

  await calma.getByRole("button", { name: "100 g" }).click();
  await expect(calma.getByRole("button", { name: "100 g" })).toHaveAttribute("aria-pressed", "true");
  await expect(calma.getByRole("button", { name: "170 g" })).toHaveAttribute("aria-pressed", "false");
  await expect(calma.getByRole("img")).toHaveAttribute("src", "/assets/calma-100.jpg");
  await expect(calma.getByRole("img")).toHaveAttribute("alt", "Vela Calma de 100 g.");
  await expect(calma.getByText("R$ 50")).toBeVisible();
  expect(decodeURIComponent((await order.getAttribute("href")) ?? "")).toContain("vela Calma, 100 g.");
  await expect(card("Clara Manhã").getByText("R$ 65")).toBeVisible();

  await calma.getByRole("button", { name: "170 g" }).click();
  await expect(calma.getByRole("img")).toHaveAttribute("src", "/assets/calma-170.jpg");
  await expect(calma.getByText("R$ 65")).toBeVisible();
  expect(decodeURIComponent((await order.getAttribute("href")) ?? "")).toContain("vela Calma, 170 g.");
});

test("the header gains its background after scrolling", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header).not.toHaveClass(/is-scrolled/);
  await page.mouse.wheel(0, 300);
  await expect(header).toHaveClass(/is-scrolled/);
});

test("the menu goes to each collection", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Rituais", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pequenos Rituais" })).toBeInViewport();
  await page.getByRole("link", { name: "Natal", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Coleção de Natal" })).toBeInViewport();
});

test("stays readable when no script loads", async ({ page }) => {
  await page.route("**/static/*.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Pequenos Rituais" })).toBeVisible();
});

test("an unknown address answers 404", async ({ page }) => {
  const response = await page.goto("/natal-2026/nao-existe/");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
});
