import type { ShouldRevalidateFunctionArgs } from "react-router";

/** As old as a price may be on the site: the catalog reader keeps its last answer as long. */
const maxAgeMs = 10 * 60_000;

/** Filters, order and view only rearrange the candles the page has, until these may have changed. */
export function sameList(
  { currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs,
  pageAgeMs = performance.now(),
) {
  return currentUrl.pathname === nextUrl.pathname && pageAgeMs < maxAgeMs ? false : defaultShouldRevalidate;
}
