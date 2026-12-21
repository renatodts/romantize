import type { CatalogProduct, Collection } from "@romantize/core";

export interface CollectionInfo {
  id: Collection;
  /** Its public address: `/colecoes/<slug>`. Customers share it, so it must not change. */
  slug: string;
  name: string;
}

/** In the order the site shows them. */
export const siteCollections: CollectionInfo[] = [
  { id: "rituais", slug: "pequenos-rituais", name: "Pequenos Rituais" },
  { id: "natal-2026", slug: "natal-2026", name: "Natal" },
];

export const collectionPath = (collection: CollectionInfo) => `/colecoes/${collection.slug}`;
export const candlePath = (product: CatalogProduct) => `/velas/${product.slug}`;

/** The collections that have a candle to show. */
export function openCollections(products: CatalogProduct[]) {
  return siteCollections.filter(({ id }) => products.some((product) => product.collection === id));
}

/** The site's order of collections, and inside each one the order the team chose. */
export function byCollection(products: CatalogProduct[]) {
  const place = (product: CatalogProduct) => siteCollections.findIndex(({ id }) => id === product.collection);
  return [...products].sort((a, b) => place(a) - place(b));
}
