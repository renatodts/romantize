import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import { Webhook } from "standardwebhooks";
import { expect, test } from "./test";

test.use({ baseURL: "http://localhost:4179", cookies: null, locale: "pt-BR" });
test.beforeEach(({ context }, { line }) => context.setExtraHTTPHeaders({ "x-forwarded-for": `sale-${line}` }));

/** The secret of the API that these tests start: `crmSecret` in store.testing.ts. */
const secret = `whsec_${Buffer.from("the key of superbaileys in tests").toString("base64")}`;

async function sizeOf(request: APIRequestContext, slug: string) {
  const { products } = await (await request.get("/api/catalog")).json();
  const product = products.find((one: { slug: string }) => one.slug === slug);
  const size = product.sizes.at(-1);
  return { sizeId: size.id as string, priceCents: size.priceCents as number };
}

/** What superbaileys sends. Answers the link of the sale, to open here. */
async function win(request: APIRequestContext, data: Record<string, unknown>) {
  const [id, at] = [randomUUID(), new Date()];
  const contact = { id: `ct-${id}`, name: "Ana Souza", whatsapp: "5548936182576", email: "ana@example.com" };
  const body = JSON.stringify({ type: "sale.won", timestamp: at.toISOString(), data: { id, version: 1, contact, ...data } });
  const answer = await request.post("/api/integration/events", {
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(at.getTime() / 1000)),
      "webhook-signature": new Webhook(secret).sign(id, at, body),
    },
    data: body,
  });
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { sale: { link: string } }).sale.link;
}

const field = (page: Page, name: string) => page.getByRole("textbox", { name });

async function complete(page: Page) {
  await field(page, "CPF").fill("52998224725");
  await field(page, "CEP").fill("01310100");
  await expect(field(page, "Rua")).toHaveValue("Avenida Paulista");
  await field(page, "Número").fill("1000");
}

const fitsScreen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const width of [390, 1280]) {
  test(`the link of a won sale takes the customer to its order at ${width} px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    const { sizeId } = await sizeOf(request, "calma");
    const link = await win(request, { items: [{ variantId: sizeId, quantity: 2 }], discountCents: 1000 });
    await page.goto(link);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sua compra");
    await expect(field(page, "Nome completo")).toHaveValue("Ana Souza");
    await expect(field(page, "WhatsApp")).toHaveValue("48 93618-2576");
    await expect(field(page, "CPF")).toHaveValue("");
    const summary = page.getByRole("region", { name: "Resumo" });
    await expect(summary).toContainText("Desconto combinado− R$ 10");
    expect(await fitsScreen(page)).toBe(true);

    await page.getByRole("button", { name: "Pagar com Pix" }).click();
    await expect(field(page, "CEP")).toBeFocused();
    await complete(page);
    await page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio").first().check();
    const total = await page.locator("dd.total").innerText();
    await page.getByRole("button", { name: "Pagar com Pix" }).click();
    await expect(page).toHaveURL(/\/pedidos\/\d+#[\w-]{20,}$/);
    const order = page.getByRole("region", { name: "Seu pedido" });
    await expect(order).toContainText("Desconto combinado");
    await expect(order).toContainText(total);
    expect(await fitsScreen(page)).toBe(true);

    // The link of the sale now leads to the same order.
    const url = page.url();
    await page.goto(link);
    await page.getByRole("link", { name: /^Abrir o pedido/ }).click();
    await expect(page).toHaveURL(url);
  });
}

for (const [name, first, change] of [
  ["another shipping", { shippingCents: 1500 }, () => ({ shippingCents: 1000 })],
  ["that the money came", {}, (itemsCents: number) => ({ received: true, receivedCents: itemsCents })],
] as const) {
  test(`a sale that says ${name} while it is open can still be confirmed`, async ({ page, request }) => {
    const { sizeId, priceCents } = await sizeOf(request, "calma");
    const sale = { id: randomUUID(), items: [{ variantId: sizeId, quantity: 1 }], ...first };
    await page.goto(await win(request, sale));
    await complete(page);
    await page.getByRole("group", { name: "Entrega", exact: true }).getByRole("radio").first().check();
    await win(request, { ...sale, version: 2, ...change(priceCents) });
    const total = page.locator("dd.total");
    const before = await total.innerText();
    await page.getByRole("button", { name: "Pagar com Pix" }).click();
    await expect(page.locator(".checkout-failure")).toBeVisible();
    await expect(total).not.toHaveText(before);
    await page.getByRole("button", { name: /Pagar com Pix|Confirmar o pedido/ }).click();
    await expect(page).toHaveURL(/\/pedidos\/\d+#/);
  });
}

test("a sale without its key, or whose candles ended, says what to do", async ({ page, request }) => {
  const { sizeId } = await sizeOf(request, "tesouros");
  const link = await win(request, { items: [{ variantId: sizeId, quantity: 10 }] });
  await page.goto(link.replace(/#.*/, ""));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compra não encontrada");
  await request.post("/testing/stock/tesouros/3");
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Uma das velas acabou");
  await expect(page.locator("main").getByRole("link", { name: "Falar no WhatsApp" })).toBeVisible();
  await request.post("/testing/stock/tesouros/50");
});
