import type { CatalogProduct, Photo } from "@romantize/core";

/** The largest size, the last one, until the visitor picks another. */
export function sizeOnShow({ sizes }: CatalogProduct, chosen?: string) {
  return sizes.find(({ label }) => label === chosen) ?? sizes[sizes.length - 1];
}

/** Every photo of the candle once, starting with the size on show. */
export function photosOnShow({ sizes }: CatalogProduct, chosen?: string): Photo[] {
  const first = sizes.find(({ label }) => label === chosen) ?? sizes[sizes.length - 1];
  const photos = [...(first ? [first] : []), ...sizes].map(({ photo }) => photo);
  return photos.filter((photo, index) => photos.findIndex(({ src }) => src === photo.src) === index);
}

/** Up to three other candles, those of the same collection first. */
export function relatedCandles(candle: CatalogProduct, products: CatalogProduct[]) {
  const others = products.filter(({ slug }) => slug !== candle.slug);
  const same = others.filter(({ collection }) => collection === candle.collection);
  return [...same, ...others.filter((other) => !same.includes(other))].slice(0, 3);
}

const making = "Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.";

export function candleText({ mood }: CatalogProduct) {
  const text = mood.trim().replace(/\.+$/, "");
  return text ? `${text}. ${making}` : making;
}

/** What search engines read about the candle. */
export function candleData(candle: CatalogProduct, url: string, origin: string) {
  return {
    "@type": "Product",
    name: `Vela ${candle.name}`,
    description: candleText(candle),
    url,
    brand: { "@type": "Brand", name: "Romantize" },
    image: photosOnShow(candle).map(({ src }) => new URL(src, origin).href),
    offers: candle.sizes.map(({ label, priceCents }) => ({
      "@type": "Offer",
      name: label,
      price: (priceCents / 100).toFixed(2),
      priceCurrency: "BRL",
      url,
    })),
  };
}
