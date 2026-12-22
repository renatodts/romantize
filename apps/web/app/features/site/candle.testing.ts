import type { CatalogCollection, CatalogProduct } from "@romantize/core";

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
    collectionSlug: "pequenos-rituais",
    collectionName: "Pequenos Rituais",
    name,
    scent: "",
    mood: "",
    description: "",
    photos: [],
    ...rest,
    sizes: prices.map((priceCents, index) => ({
      id: `${slug}-${index}`,
      sale: "off",
      label: labels[index] ?? `${index}`,
      priceCents,
      burnHours: null,
      photo: { src: `/${slug}-${index}.jpg`, alt: "", width: 3, height: 4 },
    })),
  };
}

export function collection(part: Partial<CatalogCollection>): CatalogCollection {
  const none = { wide: null, tall: null };
  return { id: "rituais", slug: "pequenos-rituais", name: "Pequenos Rituais", text: "", home: none, page: none, ...part };
}
