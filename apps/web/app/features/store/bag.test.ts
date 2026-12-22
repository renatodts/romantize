import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { addToBag, type BagEntry, bagLines, buyable, parseBag, removeFromBag, setQuantity, totalOf, unitsOf } from "./bag.ts";

const calma = candle({ name: "Calma", prices: [5000, 6500], available: 3 });
const brisa = candle({ name: "Brisa", prices: [4500], available: 10 });
const bag: BagEntry[] = [
  { size: "calma-1", quantity: 2 },
  { size: "brisa-0", quantity: 1 },
];

test.each([
  ["nothing", null, []],
  ["text that is not a bag", "{oops", []],
  ["another shape", '{"size":"a"}', []],
  ["a size twice", '[{"size":"a","quantity":2},{"size":"a","quantity":5}]', [{ size: "a", quantity: 2 }]],
  ["no unit, half a unit, no size", '[{"size":"a","quantity":0},{"size":"b","quantity":1.5},{"quantity":1},null]', []],
  ["too many units", '[{"size":"a","quantity":999}]', [{ size: "a", quantity: 10 }]],
  ["a price somebody wrote", '[{"size":"a","quantity":1,"priceCents":1}]', [{ size: "a", quantity: 1 }]],
])("a stored bag with %s", (_, text, expected) => {
  expect(parseBag(text)).toEqual(expected);
});

test("a bag holds 20 sizes at most", () => {
  const many = Array.from({ length: 25 }, (_, index) => ({ size: `s${index}`, quantity: 1 }));
  expect(parseBag(JSON.stringify(many))).toHaveLength(20);
  const full = many.slice(0, 20);
  const [size] = brisa.sizes;
  if (!size) throw new Error("no size");
  expect(addToBag(full, size)).toBe(full);
});

test("adding puts one unit, up to the ones that can be bought", () => {
  const [size] = calma.sizes;
  if (!size) throw new Error("no size");
  const once = addToBag(bag, size);
  expect(once).toEqual([...bag, { size: "calma-0", quantity: 1 }]);
  const all = addToBag(addToBag(once, size), size);
  expect(all.at(-1)?.quantity).toBe(3);
  expect(addToBag(all, size)).toBe(all);
});

test("quantity and removal touch only the sizes they name", () => {
  expect(setQuantity(bag, "calma-1", 3)).toEqual([{ size: "calma-1", quantity: 3 }, bag[1]]);
  expect(removeFromBag(bag, ["calma-1", "other"])).toEqual([bag[1]]);
});

test("the lines have today's names and prices, and the total of all units", () => {
  const lines = bagLines(bag, [calma, brisa]);
  expect(lines).toMatchObject([
    { state: "ready", candle: { name: "Calma" }, size: { label: "170 g" }, quantity: 2 },
    { state: "ready", candle: { name: "Brisa" }, quantity: 1 },
  ]);
  expect([unitsOf(lines), totalOf(lines)]).toEqual([3, 17500]);
});

test("fewer units bring the quantity down, and what cannot be bought does not count", () => {
  const sold = candle({ name: "Brisa", prices: [4500], available: 0 });
  for (const size of sold.sizes) size.sale = "sold_out";
  const wanted = [{ size: "calma-1", quantity: 9 }, { size: "calma-0", quantity: 3 }, ...bag.slice(1), { size: "old", quantity: 1 }];
  const lines = bagLines(wanted, [calma, sold]);
  expect(lines.map(({ state }) => state)).toEqual(["fewer", "ready", "sold_out", "gone"]);
  expect(buyable(lines).map(({ id, quantity }) => [id, quantity])).toEqual([["calma-1", 3], ["calma-0", 3]]);
  expect(totalOf(lines)).toBe(3 * 6500 + 3 * 5000);
  expect(bagLines(bag, [candle({ name: "Calma", prices: [1, 1] })]).map(({ state }) => state)).toEqual(["gone", "gone"]);
});
