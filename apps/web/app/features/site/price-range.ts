import { type CatalogProduct, formatPrice } from "@romantize/core";

/** `R$ 50 – R$ 65`, or one price when every size costs the same. */
export function priceRange({ sizes }: CatalogProduct) {
  const prices = sizes.map(({ priceCents }) => priceCents);
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  return lowest === highest ? formatPrice(lowest) : `${formatPrice(lowest)} – ${formatPrice(highest)}`;
}
