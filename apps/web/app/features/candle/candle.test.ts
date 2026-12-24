import { candleText, sizeAsked, sizePath } from "@romantize/core";
import { expect, test } from "vitest";
import { candle } from "../site/candle.testing.ts";
import { burnTimes, candleData, candleSummary, photosOnShow, relatedCandles, sizeOnShow } from "./candle.ts";

const calma = candle({ name: "Calma", prices: [5000, 6500] });

test("the largest size shows until another is chosen, and its photo comes first", () => {
  expect(sizeOnShow(calma)?.label).toBe("170 g");
  expect(sizeOnShow(calma, "100 g")?.priceCents).toBe(5000);
  expect(photosOnShow(calma).map(({ src }) => src)).toEqual(["/calma-1.jpg", "/calma-0.jpg"]);
  expect(photosOnShow(calma, "100 g").map(({ src }) => src)).toEqual(["/calma-0.jpg", "/calma-1.jpg"]);
});

test("an address chooses one of the candle's sizes, and any other text chooses none", () => {
  const asked = (search: string) => sizeAsked(calma, new URLSearchParams(search));
  expect(sizePath("calma", "170 g")).toBe("/velas/calma?tamanho=170-g");
  for (const { label } of calma.sizes) expect(asked(sizePath("calma", label).split("?")[1]!)).toBe(label);
  expect([asked("tamanho=100-g"), asked("tamanho=90-g"), asked("tamanho="), asked("")]).toEqual(["100 g", undefined, undefined, undefined]);
  const alike = { sizes: calma.sizes.map((size, index) => ({ ...size, label: ["Grande", "Grande +"][index]! })) };
  expect(sizeAsked(alike, new URLSearchParams("tamanho=grande"))).toBeUndefined();
});

test("a photo shared by two sizes shows once", () => {
  const [first, second] = calma.sizes;
  const shared = { ...calma, sizes: [first!, { ...second!, photo: first!.photo }] };
  expect(photosOnShow(shared)).toHaveLength(1);
});

test("the other photos come after those of the sizes, in the team's order, each once", () => {
  const more = [{ ...calma.sizes[0]!.photo, src: "/acesa.jpg" }, calma.sizes[0]!.photo, { ...calma.sizes[0]!.photo, src: "/perto.jpg" }];
  expect(photosOnShow({ ...calma, photos: more }, "100 g").map(({ src }) => src)).toEqual([
    "/calma-0.jpg",
    "/calma-1.jpg",
    "/acesa.jpg",
    "/perto.jpg",
  ]);
});

test("related candles are three others, the same collection first", () => {
  const natal = ["A", "B", "C"].map((name) => candle({ name, collection: "natal-2026" }));
  const rituals = [candle({ name: "Doce" }), calma, candle({ name: "Clara" })];
  expect(relatedCandles(calma, [...natal, ...rituals]).map(({ name }) => name)).toEqual(["Doce", "Clara", "A"]);
  expect(relatedCandles(calma, [calma])).toEqual([]);
});

test("the text starts with the mood, when there is one", () => {
  const making = "Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.";
  expect(candleText({ ...calma, mood: "Descanso, noite" })).toEqual([`Descanso, noite. ${making}`]);
  expect(candleText({ ...calma, mood: "Descanso." })).toEqual([`Descanso. ${making}`]);
  expect(candleText(calma)).toEqual([making]);
});

test("search engines read each size's price in reais, and photos where the page is served", () => {
  const data = candleData({ ...calma, sizes: [{ ...calma.sizes[0]!, priceCents: 6990 }] }, "u", "https://beta.test");
  expect(data.offers).toEqual([{ "@type": "Offer", name: "100 g", price: "69.90", priceCurrency: "BRL", url: "u" }]);
  expect(data.image).toEqual(["https://beta.test/calma-0.jpg"]);
});

test("a description takes the place of the general sentence, in paragraphs, after the mood", () => {
  expect(candleText({ ...calma, mood: "Descanso", description: "Um.\nDois." })).toEqual(["Descanso.", "Um.", "Dois."]);
  expect(candleText({ ...calma, description: "Um." })).toEqual(["Um."]);
});

test("search results get the start of the text, cut between words", () => {
  const long = candleSummary({ ...calma, description: "lavanda, ".repeat(30).trim() });
  expect(long).toMatch(/lavanda…$/);
  expect(long.length).toBeLessThanOrEqual(160);
  expect(candleSummary({ ...calma, description: "a".repeat(300) })).toHaveLength(160);
  expect(candleSummary({ ...calma, description: "Um.\nDois." })).toBe("Um. Dois.");
});

test("burn times name the size only when there is more than one", () => {
  const [small, large] = calma.sizes.map((size, index) => ({ ...size, burnHours: [25, 40][index]! }));
  expect(burnTimes({ ...calma, sizes: [large!] })).toEqual(["Cerca de 40 horas"]);
  expect(burnTimes({ ...calma, sizes: [small!, large!] })).toEqual(["100 g: cerca de 25 horas", "170 g: cerca de 40 horas"]);
  expect(burnTimes({ ...calma, sizes: [small!, { ...large!, burnHours: null }] })).toEqual(["100 g: cerca de 25 horas"]);
  expect(burnTimes({ ...calma, sizes: [{ ...small!, burnHours: 1 }] })).toEqual(["Cerca de 1 hora"]);
  expect(burnTimes(calma)).toEqual([]);
});
