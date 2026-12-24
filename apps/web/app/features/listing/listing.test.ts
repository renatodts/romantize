import { slugify } from "@romantize/core";
import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { countFilters, currentView, filterGroups, listCandles, withChoice, withoutFilters } from "./listing.ts";

const natal = { collection: "id-1", collectionSlug: "natal-2026", collectionName: "Festas" };
const candles = [
  candle({ name: "Doce Entardecer", scent: "Cereja & Avelã", prices: [5000, 6500] }),
  candle({ name: "Calma", scent: "Lavanda Francesa", prices: [5000, 6500] }),
  candle({ name: "Clara Manhã", scent: "Chá Branco", prices: [5000, 6400] }),
  candle({ name: "Belém", scent: "Vinho tinto", prices: [7000], labels: ["150 g"], ...natal }),
];
const list = (search: string) => listCandles(candles, new URLSearchParams(search)).map(({ name }) => name);

test("a candle stays with any chosen value of a group, in every group used", () => {
  expect(list("")).toHaveLength(4);
  expect(list("aroma=lavanda-francesa&aroma=cha-branco&tamanho=100-g")).toEqual(["Calma", "Clara Manhã"]);
  expect(list("aroma=lavanda-francesa&tamanho=150-g")).toEqual([]);
  expect(list("colecao=pequenos-rituais&aroma=cha-branco")).toEqual(["Clara Manhã"]);
  expect(list("aroma=nao-existe")).toEqual([]);
});

test("a collection is chosen by its address, whatever its name, and an older link still works", () => {
  expect(filterGroups(candles).find(({ name }) => name === "colecao")?.options).toEqual([
    { value: "natal-2026", label: "Festas" },
    { value: "pequenos-rituais", label: "Pequenos Rituais" },
  ]);
  expect(list("colecao=natal-2026")).toEqual(["Belém"]);
  expect(list("colecao=natal")).toEqual(["Belém"]);
});

test("sorts by the cheapest or the dearest size, and ties keep their order", () => {
  expect(list("ordem=menor-preco")).toEqual(["Doce Entardecer", "Calma", "Clara Manhã", "Belém"]);
  expect(list("ordem=maior-preco")).toEqual(["Belém", "Doce Entardecer", "Calma", "Clara Manhã"]);
  expect(list("ordem=nome")).toEqual(["Belém", "Calma", "Clara Manhã", "Doce Entardecer"]);
  expect(list("ordem=outra")).toEqual(list(""));
});

test("offers only what these candles have, sizes by number, and no group with a single value", () => {
  const groups = filterGroups(candles);
  expect(groups.find(({ name }) => name === "tamanho")?.options.map(({ label }) => label)).toEqual([
    "100 g",
    "150 g",
    "170 g",
  ]);
  expect(filterGroups(candles.slice(0, 3)).map(({ name }) => name)).toEqual(["aroma", "tamanho"]);
});

test("one choice changes and the others stay in the address", () => {
  const search = new URLSearchParams("aroma=cha-branco&tamanho=100-g&vista=1");
  expect(withChoice(search, "ordem", "nome")).toBe("?aroma=cha-branco&tamanho=100-g&vista=1&ordem=nome");
  expect(withChoice(search, "vista", "")).toBe("?aroma=cha-branco&tamanho=100-g");
  expect(withoutFilters(search)).toBe("?vista=1");
  expect(countFilters(search)).toBe(2);
});

test("an unknown view is the third", () => {
  expect(["1", "2", "3", "9", ""].map((view) => currentView(new URLSearchParams({ vista: view })))).toEqual([1, 2, 3, 3, 3]);
});

test("accents and signs leave the address", () => {
  expect(slugify("Cereja & Avelã")).toBe("cereja-avela");
  expect(slugify("150 g")).toBe("150-g");
});
