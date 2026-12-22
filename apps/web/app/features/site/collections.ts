import type { CatalogCollection, CatalogProduct } from "@romantize/core";
import type { SiteCatalog } from "./catalog-reader.ts";

export const collectionPath = ({ slug }: Pick<CatalogCollection, "slug">) => `/colecoes/${slug}`;
export const candlePath = (product: CatalogProduct) => `/velas/${product.slug}`;

/** The collections that have a candle to show, in the team's order. */
export function openCollections({ collections, products }: Pick<SiteCatalog, "collections" | "products">) {
  return collections.filter(({ id }) => products.some((product) => product.collection === id));
}
