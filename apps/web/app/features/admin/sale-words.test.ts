import type { TeamSale } from "@romantize/core";
import { expect, test } from "vitest";
import { describeMessage, saleMessage, saleMoney } from "./sale-words.ts";

const sale = (changes: Partial<TeamSale>) =>
  ({ itemsCents: 13000, discountCents: 0, shippingCents: null, received: false, ...changes }) as TeamSale;

test("says what a sale costs, and whether the shipping is in it", () => {
  expect(saleMoney(sale({}))).toBe("R$ 130, mais o frete");
  expect(saleMoney(sale({ discountCents: 1000, shippingCents: 1500 }))).toBe("R$ 135, com R$ 10 de desconto, com R$ 15 de frete");
  expect(saleMoney(sale({ shippingCents: 0 }))).toBe("R$ 130, com frete grátis");
  expect(saleMoney(sale({ received: true }))).toBe("R$ 130");
});

test("asks for the payment only of who did not pay", () => {
  const link = "https://loja.test/venda/1#k";
  expect(saleMessage({ name: "Ana Souza", link, received: false })).toMatch(/^Olá, Ana! .*pague por aqui: https:\/\/loja\.test\/venda\/1#k$/);
  expect(saleMessage({ name: "", link, received: true })).toMatch(/^Olá! Recebemos o seu pagamento\./);
});

test("tells a message that needs somebody from one that does not", () => {
  const message = { at: "", version: 1, direction: "in", type: "sale.won", subject: "deal_88", problem: "" } as const;
  expect(describeMessage({ ...message, result: "refused", problem: "data.items" })).toMatchObject({
    title: "Venda ganha deal_88",
    problem: "Campo errado: data.items",
    bad: true,
  });
  expect(describeMessage({ ...message, result: "ignored" }).bad).toBe(false);
  expect(describeMessage({ ...message, type: "message.changed", subject: "e2a9", result: "ignored" }).title).toBe("Envio de mensagem e2a9");
  expect(describeMessage({ ...message, type: "x", subject: "", result: "refused" }).title).toBe("Mensagem desconhecida");
});
