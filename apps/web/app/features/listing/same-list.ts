import type { ShouldRevalidateFunctionArgs } from "react-router";

/** Filters, order and view only rearrange the candles the page already has. */
export function sameList({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname === nextUrl.pathname ? false : defaultShouldRevalidate;
}
