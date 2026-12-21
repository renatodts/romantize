import { describe, expect, test } from "vitest";
import { editWhatsapp, formatWhatsapp } from "./whatsapp-format.ts";

describe("formatWhatsapp", () => {
  test.each([
    ["", ""],
    ["4", "(4"],
    ["4893", "(48) 93"],
    ["48936182576", "(48) 93618-2576"],
    ["4836182576", "(48) 3618-2576"],
    ["+5548936182576", "+55 (48) 93618-2576"],
    ["5548936182576", "+55 (48) 93618-2576"],
    ["+", "+"],
    ["+55", "+55"],
    ["+351912345678", "+351912345678"],
    ["12345678901234", "12345678901234"],
    ["não tenho", "não tenho"],
  ])("%j becomes %j", (raw, formatted) => {
    expect(formatWhatsapp(raw)).toBe(formatted);
  });
});

describe("editWhatsapp", () => {
  test("keeps the caret after the digit that was typed", () => {
    // "7" typed after "(48) 93".
    expect(editWhatsapp("(48) 93618-2576", "(48) 937618-257", 8)).toEqual({
      value: "(48) 93761-8257",
      caret: 8,
    });
  });

  test("deleting a separator deletes the digit before it", () => {
    // Backspace over the hyphen of "(48) 93618-2576".
    expect(editWhatsapp("(48) 93618-2576", "(48) 936182576", 10)).toEqual({
      value: "(48) 93612-576",
      caret: 9,
    });
  });
});
