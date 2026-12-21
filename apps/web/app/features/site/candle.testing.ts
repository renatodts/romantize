import type { CatalogProduct } from "@romantize/core";

interface Options extends Partial<Omit<CatalogProduct, "sizes">> {
  prices?: number[];
  labels?: string[];
}

/** A candle for a test, with one size per price. */
export function candle({ prices = [5000], labels = ["100 g", "170 g"], ...rest }: Options): CatalogProduct {
  const name = rest.name ?? "Calma";
  const slug = rest.slug ?? name.toLowerCase();
  return {
    slug,
    collection: "rituais",
    name,
    scent: "",
    mood: "",
    ...rest,
    sizes: prices.map((priceCents, index) => ({
      label: labels[index] ?? `${index}`,
      priceCents,
      photo: { src: `/${slug}-${index}.jpg`, alt: "", width: 3, height: 4 },
    })),
  };
}
