import type { CatalogProduct } from "@romantize/core";
import { expect, test } from "vitest";
import { orderHint, shelfSummary } from "./shelf-copy.ts";

const candle = (...labels: string[]): CatalogProduct => ({
  slug: "x",
  collection: "rituais",
  name: "X",
  scent: "",
  mood: "",
  sizes: labels.map((label) => ({ label, priceCents: 1, photo: { src: "", alt: "", width: 1, height: 1 } })),
});
const three = [candle("100 g", "170 g"), candle("100 g", "170 g"), candle("100 g", "170 g")];

test("today's candles give today's copy", () => {
  expect(shelfSummary(three)).toBe("Três fragrâncias, em 100 g e 170 g.");
  expect(orderHint(three)).toBe("Escolha o tamanho e peça pelo WhatsApp.");
  expect(shelfSummary([candle("150 g"), candle("150 g"), candle("150 g")], "vidro de ")).toBe(
    "Três fragrâncias, em vidro de 150 g.",
  );
});

test("the copy follows what is on the shelf", () => {
  expect(shelfSummary([candle("100 g")])).toBe("Uma fragrância, em 100 g.");
  expect(orderHint([candle("100 g")])).toBe("Peça pelo WhatsApp.");
  expect(shelfSummary([candle("100 g", "170 g", "300 g")])).toBe("Uma fragrância, em 100 g, 170 g e 300 g.");
  expect(shelfSummary(Array.from({ length: 11 }, () => candle("100 g")))).toBe("11 fragrâncias, em 100 g.");
});
