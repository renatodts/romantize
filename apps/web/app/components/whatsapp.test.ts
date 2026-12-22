import { whatsappUrl } from "@romantize/core";
import { expect, test } from "vitest";
import { bagQuestion, candleQuestion, giveUpQuestion } from "./whatsapp.ts";

test("the message names the candle and the size, and survives the URL", () => {
  const url = new URL(whatsappUrl("5548936182576", candleQuestion("Clara Manhã", "100 g")));
  expect(url.origin + url.pathname).toBe("https://wa.me/5548936182576");
  expect([...url.searchParams]).toEqual([
    ["text", "Olá! Gostaria de saber mais sobre a vela Clara Manhã, 100 g."],
  ]);
});

test("the question about a bag names what is in it", () => {
  const calma = { quantity: 2, candle: { name: "Calma" }, size: { label: "170 g" } };
  expect(bagQuestion([calma, { ...calma, quantity: 1, candle: { name: "Belém" } }])).toBe(
    "Olá! Preciso de ajuda para comprar pelo site: 2 × Calma, 170 g; 1 × Belém, 170 g.",
  );
  expect(bagQuestion([])).toBe("Olá! Preciso de ajuda para comprar pelo site.");
});

test("giving up names the order when the page knows it", () => {
  expect(giveUpQuestion(1001)).toBe("Olá! Quero desistir da compra do pedido 1001 da Romantize.");
  expect(giveUpQuestion()).toBe("Olá! Quero desistir da compra que fiz no site da Romantize.");
});
