import { expect, test } from "vitest";
import { describeMessage } from "./sale-words.ts";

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
