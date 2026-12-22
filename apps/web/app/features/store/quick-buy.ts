import type { CatalogProduct } from "@romantize/core";

/** The candles that can be bought now in at least one size. */
export const candlesForSale = (candles: CatalogProduct[]) =>
  candles.filter(({ sizes }) => sizes.some(({ sale }) => sale === "open"));

/** The size the visitor picked or, before that, the largest one for sale. The sizes come from the smallest. */
export function sizeToBuy({ sizes }: CatalogProduct, chosen?: string) {
  return sizes.find(({ id }) => id === chosen) ?? sizes.findLast(({ sale }) => sale === "open") ?? sizes[sizes.length - 1];
}
