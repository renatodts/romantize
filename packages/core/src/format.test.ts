import { expect, test } from "vitest";
import { fragranceCount, formatCep, formatCnpj, formatPhone, formatPrice, formatWhatsapp } from "./format.ts";

test.each([
  [7000, "R$ 70"],
  [6990, "R$ 69,90"],
  [6905, "R$ 69,05"],
  [125000, "R$ 1.250"],
  [123456789, "R$ 1.234.567,89"],
  [50, "R$ 0,50"],
])("%i cents read %s", (cents, text) => expect(formatPrice(cents)).toBe(text));

test("phones, CNPJ and CEP read as people write them", () => {
  expect(formatWhatsapp("5548936182576")).toBe("+55 48 93618-2576");
  expect(formatWhatsapp("554832221111")).toBe("+55 48 3222-1111");
  expect(formatWhatsapp("351912345678")).toBe("+351912345678");
  expect(formatPhone("5548999990010")).toBe("(48) 99999-0010");
  expect(formatPhone("554832221111")).toBe("(48) 3222-1111");
  expect(formatPhone("351912345678")).toBe("+351912345678");
  expect(formatCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
  expect(formatCep("88010000")).toBe("88010-000");
});

test("a collection's phrase starts with how many fragrances it has", () => {
  expect(fragranceCount(3, "para desacelerar")).toBe("Três fragrâncias para desacelerar");
  expect(fragranceCount(1, "")).toBe("Uma fragrância");
  expect(fragranceCount(11, "")).toBe("11 fragrâncias");
  expect(fragranceCount(0, "")).toBe("Nenhuma fragrância");
});
