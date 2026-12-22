import type { CatalogProduct } from "@romantize/core";
import { slugify } from "../listing/listing.ts";
import { openCollections } from "../site/collections.ts";

export const maxLength = 60;

/** What the visitor searched, from the address. */
export const readSearch = (url: string) =>
  (new URL(url).searchParams.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength).trim();

/** Words that say nothing about which candle: "vela de lavanda" looks for "lavanda". */
const ignored = new Set("vela velas a o as os um uma e de da do das dos com para no na".split(" "));

const words = (text: string) => slugify(text).split("-").filter(Boolean);

/** The candles where every word searched starts a word of the name, scent, moment or collection. */
export function searchCandles(products: CatalogProduct[], search: string) {
  const asked = words(search);
  if (asked.length === 0) return [];
  const wanted = asked.filter((word) => !ignored.has(word));
  const collections = openCollections(products);
  return products.filter(({ name, scent, mood, collection }) => {
    const collectionName = collections.find(({ id }) => id === collection)?.name ?? "";
    const own = words([name, scent, mood, collectionName].join(" "));
    return wanted.every((word) => own.some((mine) => mine.startsWith(word)));
  });
}

/** Each scent on sale once, to suggest a search. */
export const scents = (products: CatalogProduct[]) => [
  ...new Set(products.map(({ scent }) => scent.trim()).filter(Boolean)),
];
