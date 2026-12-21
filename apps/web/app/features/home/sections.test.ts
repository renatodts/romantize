import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { homeSections } from "./sections.ts";

const natal = candle({ collection: "natal-2026" });

test("one photo per collection with candles, Pequenos Rituais first", () => {
  const sections = homeSections([natal, candle({}), candle({}), candle({})]);
  expect(sections.map(({ name }) => name)).toEqual([
    "Pequenos Rituais",
    "Natal",
    "Todas as velas",
    "Nossa história",
  ]);
  expect(sections[0]?.text).toBe("Três fragrâncias para desacelerar");
  expect(sections[1]?.text).toBe("Uma fragrância para celebrar");
});

test("without candles only the two fixed photos stay", () => {
  expect(homeSections([]).map(({ id }) => id)).toEqual(["velas", "historia"]);
});
