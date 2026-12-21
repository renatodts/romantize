import { expect, test } from "vitest";
import { candle } from "./candle.testing.ts";
import { priceRange } from "./price-range.ts";

test.each([
  [[5000, 6500], "R$ 50 – R$ 65"],
  [[6500, 5000], "R$ 50 – R$ 65"],
  [[7000], "R$ 70"],
  [[7000, 7000], "R$ 70"],
  [[5000, 6990], "R$ 50 – R$ 69,90"],
])("%j reads as %s", (prices, text) => {
  expect(priceRange(candle({ prices }))).toBe(text);
});
