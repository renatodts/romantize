import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { candlesForSale, sizeToBuy } from "./quick-buy.ts";

const calma = candle({ name: "Calma", prices: [5000, 6500], available: 3 });
const soldOut = candle({ name: "Brisa", prices: [5000, 6500] });
for (const size of soldOut.sizes) size.sale = "sold_out";

test("only candles with a size for sale are offered", () => {
  expect(candlesForSale([soldOut, calma, candle({ name: "Lua" })])).toEqual([calma]);
});

test("the size on show is the largest one for sale, until another is picked", () => {
  const [small, large] = calma.sizes;
  expect(sizeToBuy(calma)).toBe(large);
  expect(sizeToBuy(calma, small?.id)).toBe(small);
  const half = candle({ name: "Calma", prices: [5000, 6500], available: 3 });
  Object.assign(half.sizes[1] ?? {}, { sale: "sold_out", available: 0 });
  expect(sizeToBuy(half)).toBe(half.sizes[0]);
  expect(sizeToBuy(half, half.sizes[1]?.id)).toBe(half.sizes[1]);
});
