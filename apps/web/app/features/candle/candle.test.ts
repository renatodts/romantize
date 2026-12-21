import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { candleData, candleText, photosOnShow, relatedCandles, sizeOnShow } from "./candle.ts";

const calma = candle({ name: "Calma", prices: [5000, 6500] });

test("the largest size shows until another is chosen, and its photo comes first", () => {
  expect(sizeOnShow(calma)?.label).toBe("170 g");
  expect(sizeOnShow(calma, "100 g")?.priceCents).toBe(5000);
  expect(photosOnShow(calma).map(({ src }) => src)).toEqual(["/calma-1.jpg", "/calma-0.jpg"]);
  expect(photosOnShow(calma, "100 g").map(({ src }) => src)).toEqual(["/calma-0.jpg", "/calma-1.jpg"]);
});

test("a photo shared by two sizes shows once", () => {
  const [first, second] = calma.sizes;
  const shared = { ...calma, sizes: [first!, { ...second!, photo: first!.photo }] };
  expect(photosOnShow(shared)).toHaveLength(1);
});

test("related candles are three others, the same collection first", () => {
  const natal = ["A", "B", "C"].map((name) => candle({ name, collection: "natal-2026" }));
  const rituals = [candle({ name: "Doce" }), calma, candle({ name: "Clara" })];
  expect(relatedCandles(calma, [...natal, ...rituals]).map(({ name }) => name)).toEqual(["Doce", "Clara", "A"]);
  expect(relatedCandles(calma, [calma])).toEqual([]);
});

test("the text starts with the mood, when there is one", () => {
  const making = "Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.";
  expect(candleText({ ...calma, mood: "Descanso, noite" })).toBe(`Descanso, noite. ${making}`);
  expect(candleText({ ...calma, mood: "Descanso." })).toBe(`Descanso. ${making}`);
  expect(candleText(calma)).toBe(making);
});

test("search engines read each size's price in reais, and photos where the page is served", () => {
  const data = candleData({ ...calma, sizes: [{ ...calma.sizes[0]!, priceCents: 6990 }] }, "u", "https://beta.test");
  expect(data.offers).toEqual([{ "@type": "Offer", name: "100 g", price: "69.90", priceCurrency: "BRL", url: "u" }]);
  expect(data.image).toEqual(["https://beta.test/calma-0.jpg"]);
});
