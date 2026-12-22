import { expect, test } from "vitest";
import { describeMessage, saleMessage } from "./sale-words.ts";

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
