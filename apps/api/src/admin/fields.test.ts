import { describe, expect, test } from "vitest";
import { parsePrice } from "@romantize/core";
import { parseCep, parseCnpj, parseState, parseWhatsapp, wholeNumber } from "./fields.ts";

test.each([
  ["69,90", 6990],
  ["69,9", 6990],
  ["70", 7000],
  ["R$ 1.250", 125000],
  ["1.250,05", 125005],
  ["0,50", 50],
  ["0", null],
  ["0,00", null],
  ["-1", null],
  ["abc", null],
  ["69.90", null],
  ["1.25", null],
  ["69,999", null],
  ["100.000", null],
])("the price %s is %s", (text, cents) => expect(parsePrice(text)).toBe(cents));

describe("CNPJ", () => {
  test.each([
    ["11.222.333/0001-81", "11222333000181"],
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["12abc34501de35", "12ABC34501DE35"],
    ["11.222.333/0001-82", null],
    ["12.ABC.345/01DE-36", null],
    ["11.111.111/1111-11", null],
    ["11222333", null],
  ])("%s is read as %s", (text, cnpj) => expect(parseCnpj(text)).toBe(cnpj));
});

test.each([
  ["+55 48 93618-2576", "5548936182576"],
  ["(48) 93618-2576", "5548936182576"],
  ["48 3222-1111", "554832221111"],
  ["55 93618-2576", "5555936182576"],
  ["93618-2576", null],
  ["+55 93618-2576", null],
  ["+56 9 1234 5678", null],
  ["+34 912 345 678", null],
  ["20 93618-2576", null],
  ["48 13618-2576", null],
  ["48 93618-2576 ramal 2", null],
])("the WhatsApp %s is read as %s", (text, digits) => expect(parseWhatsapp(text)).toBe(digits));

test("CEP, state and whole numbers", () => {
  expect(parseCep("88010-000")).toBe("88010000");
  expect(parseCep("8801-0000")).toBeNull();
  expect(parseState("sc")).toBe("SC");
  expect(parseState("XX")).toBeNull();
  const days = wholeNumber(0, 60);
  expect([days("0"), days("60"), days("61"), days("1,5"), days("-1")]).toEqual([0, 60, null, null, null]);
});
