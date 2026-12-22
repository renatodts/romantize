import { expect, test } from "vitest";
import { candle, collection } from "../site/candle.testing.ts";
import { homeSections } from "./sections.ts";

const image = (src: string) => ({ src, width: 1, height: 1 });
const collections = [
  collection({ id: "rituais", name: "Pequenos Rituais", text: "para desacelerar" }),
  collection({ id: "natal", name: "Natal", home: { wide: image("natal"), tall: null } }),
];

test("one photo per collection with candles, in the team's order, with the number of fragrances", () => {
  const products = [candle({ collection: "natal" }), candle({}), candle({}), candle({})];
  const sections = homeSections({ products, collections, banners: {} });
  expect(sections.map(({ name }) => name)).toEqual(["Pequenos Rituais", "Natal", "Todas as velas", "Nossa história"]);
  expect(sections[0]).toMatchObject({ text: "Três fragrâncias para desacelerar", photo: null });
  expect(sections[1]).toMatchObject({ text: "Uma fragrância", photo: { tall: { src: "natal" } } });
});

test("a photo sells only the candles of its collection that can be bought now", () => {
  const products = [candle({ name: "Calma", available: 2 }), candle({ name: "Lua" }), candle({ collection: "natal" })];
  const names = homeSections({ products, collections, banners: {} }).map(({ forSale }) => forSale.map(({ name }) => name));
  expect(names).toEqual([["Calma"], [], [], []]);
});

test("the fixed photos are the panel's, or the built-in ones before the API ever answers", () => {
  const velas = { title: "Velas", text: "", wide: image("nova"), tall: null };
  const sections = homeSections({ products: [], collections, banners: { velas } });
  expect(sections.map(({ id }) => id)).toEqual(["velas", "historia"]);
  expect(sections[0]).toMatchObject({ name: "Velas", text: "", photo: { wide: { src: "nova" } }, link: { href: "/velas" } });
  expect(sections[1]).toMatchObject({
    name: "Nossa história",
    photo: { wide: { src: "/assets/banners/home-historia-wide.jpg" } },
  });
});
