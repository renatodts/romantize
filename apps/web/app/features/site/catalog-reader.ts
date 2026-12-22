import type { Catalog } from "@romantize/core";

/** How long the pages may still show the last products it read, when the API stops answering. */
const maxAgeMs = 10 * 60_000;

export interface SiteCatalog {
  products: Catalog["products"];
  collections: Catalog["collections"];
  /** Without a place until the API answers for the first time. */
  banners: Catalog["banners"];
  /** Unknown until the API answers for the first time. */
  store: Catalog["store"] | null;
  state: "fresh" | "kept" | "none";
}

/**
 * Whether the site has a store, which goes on serving the orders it has while its sales are paused. Without one, it
 * never took an order. Accounts exist only with a store.
 */
export const hasStore = ({ store }: Pick<SiteCatalog, "store">) => Boolean(store?.selling || store?.accounts);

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
      // An API older than this site, which runs for a moment during an update.
      if (!catalog.collections) throw new Error("no collections in the answer");
      last = { catalog, at: now() };
      return { ...catalog, state: "fresh" };
    } catch (error) {
      console.error("catalog not read:", error instanceof Error ? error.message : error);
      if (!last) return { products: [], collections: [], banners: {}, store: null, state: "none" };
      // The company's number and the banners change far less than a price, so they have no limit.
      const recent = now() - last.at <= maxAgeMs;
      return {
        products: recent ? last.catalog.products : [],
        collections: recent ? last.catalog.collections : [],
        banners: last.catalog.banners,
        store: last.catalog.store,
        state: recent ? "kept" : "none",
      };
    }
  };
}
