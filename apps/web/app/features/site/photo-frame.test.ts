import { expect, test } from "vitest";
import { fillsFrame } from "./photo-frame.ts";

test("an upright photo fills the frame, and any other is shown whole", () => {
  expect(fillsFrame({ width: 1050, height: 1400 })).toBe(true);
  expect(fillsFrame({ width: 1600, height: 2000 })).toBe(true);
  expect(fillsFrame({ width: 676, height: 720 })).toBe(false);
  expect(fillsFrame({ width: 1600, height: 900 })).toBe(false);
});
