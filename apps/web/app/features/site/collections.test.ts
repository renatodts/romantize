import { expect, test } from "vitest";
import { candle, collection } from "./candle.testing.ts";
import { collectionPath, openCollections } from "./collections.ts";

const collections = [collection({ id: "a", name: "Mães" }), collection({ id: "b", slug: "natal-2026" })];

test("a collection without a candle is not shown, and the others keep the team's order", () => {
  const products = [candle({ collection: "b" }), candle({ collection: "a" })];
  expect(openCollections({ collections, products }).map(({ id }) => id)).toEqual(["a", "b"]);
  expect(openCollections({ collections, products: products.slice(0, 1) }).map(({ id }) => id)).toEqual(["b"]);
  expect(openCollections({ collections, products: [] })).toEqual([]);
});

test("the address customers share", () => {
  expect(collectionPath(collections[1]!)).toBe("/colecoes/natal-2026");
});
