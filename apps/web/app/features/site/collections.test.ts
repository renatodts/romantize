import { expect, test } from "vitest";
import { candle } from "./candle.testing.ts";
import { byCollection, collectionPath, openCollections, siteCollections } from "./collections.ts";

const natal = [candle({ name: "Tesouros", collection: "natal-2026" }), candle({ name: "Belém", collection: "natal-2026" })];
const rituals = [candle({ name: "Doce" }), candle({ name: "Calma" })];

test("Pequenos Rituais comes first, and each collection keeps the team's order", () => {
  expect(byCollection([...natal, ...rituals]).map(({ name }) => name)).toEqual(["Doce", "Calma", "Tesouros", "Belém"]);
});

test("a collection without a candle is not shown", () => {
  expect(openCollections(rituals).map(({ name }) => name)).toEqual(["Pequenos Rituais"]);
  expect(openCollections([])).toEqual([]);
});

test("the addresses customers share", () => {
  expect(siteCollections.map(collectionPath)).toEqual(["/colecoes/pequenos-rituais", "/colecoes/natal-2026"]);
});
