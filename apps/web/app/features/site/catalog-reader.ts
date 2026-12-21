import type { Catalog } from "@romantize/core";

/** How long the pages may still show the last products it read, when the API stops answering. */
const maxAgeMs = 10 * 60_000;

export interface SiteCatalog {
  products: Catalog["products"];
  /** Unknown until the API answers for the first time. */
  store: Catalog["store"] | null;
  state: "fresh" | "kept" | "none";
}

interface Options {
  url: string;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

/** Reads the catalog on every visit, and remembers the last good answer for when the API is down. */
export function createCatalogReader({ url, fetch: get = fetch, now = Date.now, timeoutMs = 2000 }: Options) {
  let last: { catalog: Catalog; at: number } | undefined;

  return async function readCatalog(): Promise<SiteCatalog> {
    try {
      const response = await get(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const catalog = (await response.json()) as Catalog;
      last = { catalog, at: now() };
      return { ...catalog, state: "fresh" };
    } catch (error) {
      console.error("catalog not read:", error instanceof Error ? error.message : error);
      if (!last) return { products: [], store: null, state: "none" };
      // The company's number changes far less than a price, so it is kept with no limit.
      const recent = now() - last.at <= maxAgeMs;
      return {
        products: recent ? last.catalog.products : [],
        store: last.catalog.store,
        state: recent ? "kept" : "none",
      };
    }
  };
}
