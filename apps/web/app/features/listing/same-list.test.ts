import type { ShouldRevalidateFunctionArgs } from "react-router";
import { expect, test } from "vitest";
import { sameList } from "./same-list.ts";

const change = (to: string) =>
  ({
    currentUrl: new URL("https://x.test/velas"),
    nextUrl: new URL(to, "https://x.test"),
    defaultShouldRevalidate: true,
  }) as ShouldRevalidateFunctionArgs;

test("a filter keeps the candles for ten minutes, and then reads the prices again", () => {
  expect(sameList(change("/velas?vista=1"), 9 * 60_000)).toBe(false);
  expect(sameList(change("/velas?vista=1"), 10 * 60_000)).toBe(true);
  expect(sameList(change("/colecoes/natal-2026"), 0)).toBe(true);
});
