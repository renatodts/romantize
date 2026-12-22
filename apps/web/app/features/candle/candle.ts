import type { CatalogProduct, Photo } from "@romantize/core";

/** The largest size, the last one, until the visitor picks another. */
export function sizeOnShow({ sizes }: CatalogProduct, chosen?: string) {
  return sizes.find(({ label }) => label === chosen) ?? sizes[sizes.length - 1];
}

/** Every photo of the candle once: the size on show, the other sizes, and then the ones beyond them. */
export function photosOnShow({ sizes, photos: more }: CatalogProduct, chosen?: string): Photo[] {
  const first = sizes.find(({ label }) => label === chosen) ?? sizes[sizes.length - 1];
  const photos = [...(first ? [first] : []), ...sizes].map(({ photo }) => photo).concat(more);
  return photos.filter((photo, index) => photos.findIndex(({ src }) => src === photo.src) === index);
}

/** Up to three other candles, those of the same collection first. */
export function relatedCandles(candle: CatalogProduct, products: CatalogProduct[]) {
  const others = products.filter(({ slug }) => slug !== candle.slug);
  const same = others.filter(({ collection }) => collection === candle.collection);
  return [...same, ...others.filter((other) => !same.includes(other))].slice(0, 3);
}

const making = "Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.";

/** What the page says of the candle, in paragraphs: the mood, and then what the team wrote. */
export function candleText({ mood, description }: CatalogProduct) {
  const start = mood.trim().replace(/\.+$/, "");
  if (description) return [...(start ? [`${start}.`] : []), ...description.split("\n")];
  return [start ? `${start}. ${making}` : making];
}

/** The start of the text, for search results and shared links, cut between two words. */
export function candleSummary(candle: CatalogProduct, longest = 160) {
  const text = candleText(candle).join(" ");
  if (text.length <= longest) return text;
  const cut = text.slice(0, longest);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > 0 ? space : longest - 1).replace(/[\s.,;:]+$/, "")}…`;
}

/** The burn time of each size that has one. */
export function burnTimes({ sizes }: CatalogProduct) {
  return sizes.flatMap(({ label, burnHours }) => {
    if (!burnHours) return [];
    const time = `erca de ${burnHours} ${burnHours === 1 ? "hora" : "horas"}`;
    return [sizes.length === 1 ? `C${time}` : `${label}: c${time}`];
  });
}

/** What search engines read about the candle. */
export function candleData(candle: CatalogProduct, url: string, origin: string) {
  return {
    "@type": "Product",
    name: `Vela ${candle.name}`,
    description: candleText(candle).join(" "),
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
