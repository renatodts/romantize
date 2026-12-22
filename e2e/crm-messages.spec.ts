import type { Page } from "@playwright/test";
import { crmSite, joinTeam } from "./team";
import { expect, test } from "./test";

test.use({ baseURL: crmSite, locale: "pt-BR" });
test.describe.configure({ mode: "serial" });

let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await joinTeam(browser, "caio@example.com", crmSite);
});
test.afterAll(() => page.context().close());

const post = async (path: string, data?: object) => expect((await page.context().request.post(`/testing/crm/${path}`, { data })).status()).toBe(204);
const received = async () => ((await (await page.context().request.get("/testing/crm/received")).json()) as { data: { text: string } }[]).length;
const fitsScreen = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const sale = () => page.locator("article").filter({ hasText: "Cliente de exemplo", visible: true }).filter({ hasText: /Falta completar|Link enviado|Não sabemos/ }).last();
const dialog = () => page.getByRole("dialog");
const sendButton = () => dialog().getByRole("button", { name: "Enviar para (48) 99999-0000" });

/** A new sale of the CRM, with its conversation, at the end of its column. */
async function simulate(width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/admin/integracao");
  await page.getByRole("button", { name: "Simular uma venda", exact: true }).click();
  await expect(page).toHaveURL(/show=crm$/);
  await post("conversations");
  await page.reload();
  if (width < 1024) await page.getByRole("tab", { name: /^Cliente/ }).click();
  await expect(sale()).toContainText("Falta completar");
}

for (const width of [390, 1280]) {
  test(`one touch sends the link, and the number leads to the conversation, in ${width} px`, async () => {
    await post("answer", { body: { status: "sent" } });
    await simulate(width);
    const before = await received();
    await expect(sale().getByRole("link", { name: "(48) 99999-0000, ver conversa no CRM" })).toHaveAttribute("href", /^https:\/\/127\.0\.0\.1:\d+\/conversas\/simulado-/);
    await sale().getByRole("button", { name: "Enviar link" }).click();
    await expect(dialog().getByRole("link", { name: "Ver conversa" })).toBeVisible();
    await dialog().getByRole("button", { name: "Enviar de outro jeito" }).click();
    await expect(page.getByText("Copiar o link")).toBeVisible();
    // Before the menu has the focus, Escape is still of the dialog under it.
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest("[data-slot=sheet-content], [role=menu]")))).toBe(true);
    await page.keyboard.press("Escape");
    await sendButton().click();
    await expect(page.getByText("Mensagem enviada.")).toBeVisible();
    await expect(dialog()).toBeHidden();
    await expect(sale()).toContainText("Link enviado hoje");
    expect(await fitsScreen()).toBe(true);
    expect([page.context().pages().length, (await received()) - before]).toEqual([1, 1]);
  });
}

test("one that did not leave says why, keeps what was typed and offers the ordinary WhatsApp", async () => {
  await page.context().route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "WhatsApp" }));
  await simulate(390);
  await post("answer", { status: 503, body: { error: "whatsapp_disconnected" } });
  await sale().getByRole("button", { name: "Enviar link" }).click();
  await dialog().getByRole("textbox", { name: "Mensagem" }).fill("Oi! Segue o link:");
  await sendButton().click();
  await expect(dialog()).toContainText("A mensagem não saiu");
  await expect(dialog()).toContainText("O WhatsApp da loja está desconectado no CRM.");
  await expect(dialog().getByRole("textbox", { name: "Mensagem" })).toHaveValue("Oi! Segue o link:");
  expect(await fitsScreen()).toBe(true);
  await dialog().getByRole("button", { name: "Usar o WhatsApp comum" }).click();
  const popup = page.waitForEvent("popup");
  await dialog().getByRole("button", { name: "Abrir o WhatsApp comum" }).click();
  await (await popup).waitForURL(/wa\.me\/5548999990000\?text=Oi!/);
  await (await popup).close();
  await expect(sale()).toContainText("Link enviado hoje");
});

test("while nobody knows if it left, no other goes, until someone looks at the conversation", async () => {
  await simulate(1280);
  await post("answer", { status: 500 });
  await sale().getByRole("button", { name: "Enviar link" }).click();
  await sendButton().click();
  await expect(dialog()).toContainText("Não sabemos se a mensagem saiu");
  await expect(sendButton()).toBeDisabled();
  await expect(dialog().getByRole("button", { name: "Já conferi, enviar outra" })).toBeHidden();
  await dialog().getByRole("button", { name: "Fechar" }).click();
  await expect(sale()).toContainText("Não sabemos se a mensagem saiu");

  await post("later/17");
  await sale().getByRole("button", { name: "Enviar link" }).click();
  const before = await received();
  await dialog().getByRole("button", { name: "Já conferi, enviar outra" }).click();
  // One that does not leave now holds nothing.
  await post("answer", { status: 503 });
  await sendButton().click();
  await expect(dialog()).toContainText("O CRM está fora do ar agora.");
  await post("answer", { body: { status: "sent" } });
  await sendButton().click();
  await expect(page.getByText("Mensagem enviada.")).toBeVisible();
  await expect(sale()).not.toContainText("Não sabemos");
  expect((await received()) - before).toBe(2);
});
