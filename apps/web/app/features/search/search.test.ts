import { expect, test } from "vitest";
import { candle } from "../site/candle.testing";
import { readSearch, scents, searchCandles } from "./search";

const products = [
  candle({ name: "Doce Entardecer", scent: "Cereja & Avelã", mood: "Aconchego, recompensa, fim de tarde" }),
  candle({ name: "Calma", scent: "Lavanda Francesa", mood: "Descanso, desacelerar, noite" }),
  candle({ name: "Clara Manhã", scent: "Chá Branco", mood: "Leveza, recomeço, frescor" }),
  candle({ name: "Grande Alegria", scent: "Laranja e canela", collectionName: "Natal" }),
  candle({ name: "Tesouros", scent: "Cedro e mirra", collectionName: "Natal" }),
  candle({ name: "Belém", scent: "", collectionName: "Natal" }),
];
const natal = ["Grande Alegria", "Tesouros", "Belém"];

test.each([
  ["cereja avela", ["Doce Entardecer"]],
  ["Cereja & Avelã", ["Doce Entardecer"]],
  ["NOITE", ["Calma"]],
  ["vela de natal", natal],
  ["manha", ["Clara Manhã"]],
  ["aroma de lavanda", ["Calma"]],
  ["la", ["Calma", "Grande Alegria"]],
  ["velas", products.map(({ name }) => name)],
  ["anha", []],
  ["lavanda canela", []],
  ["", []],
  ["&", []],
])("searching for %j finds %j", (search, names) => {
  expect(searchCandles(products, search).map(({ name }) => name)).toEqual(names);
});

test("reads the search from the address, clean and cut at 60 characters", () => {
  const read = (q: string) => readSearch(`https://romantize.com/busca?q=${encodeURIComponent(q)}`);
  expect(read("  chá   branco ")).toBe("chá branco");
  expect(read("a".repeat(70))).toHaveLength(60);
  expect(readSearch("https://romantize.com/busca")).toBe("");
});

test("suggests each scent once, and never an empty one", () => {
  expect(scents([...products, candle({ scent: "Chá Branco" })])).toEqual([
    "Cereja & Avelã",
    "Lavanda Francesa",
    "Chá Branco",
    "Laranja e canela",
    "Cedro e mirra",
  ]);
});
