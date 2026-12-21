import { expect, test } from "vitest";
import { candleQuestion, whatsappUrl } from "./whatsapp.ts";

test("the message names the candle and the size, and survives the URL", () => {
  const url = new URL(whatsappUrl("5548936182576", candleQuestion("Clara Manhã", "100 g")));
  expect(url.origin + url.pathname).toBe("https://wa.me/5548936182576");
  expect([...url.searchParams]).toEqual([
    ["text", "Olá! Gostaria de saber mais sobre a vela Clara Manhã, 100 g."],
  ]);
});
