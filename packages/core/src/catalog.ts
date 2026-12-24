import { slugify } from "./format.ts";
import type { Cards, Sale } from "./store.ts";

export interface Image {
  src: string;
  width: number;
  height: number;
}

export interface Photo extends Image {
  alt: string;
}

/** One place of the site, for computers and for phones. The team may have sent only one, or none. */
export interface Banner {
  wide: Image | null;
  tall: Image | null;
}

export interface CatalogSize {
  id: string;
  label: string;
  priceCents: number;
  burnHours: number | null;
  photo: Photo;
  sale: Sale;
  /** How many units can be bought now, never more than the limit of one purchase. */
  available: number;
}

export interface CatalogProduct {
  slug: string;
  /** The `id` of its collection. */
  collection: string;
  collectionSlug: string;
  collectionName: string;
  name: string;
  scent: string;
  mood: string;
  /** Paragraphs separated by line breaks. */
  description: string;
  sizes: CatalogSize[];
  /** Beyond the photo of each size. */
  photos: Photo[];
}

export interface CatalogCollection {
  id: string;
  /** Its public address: `/colecoes/<slug>`. Customers share it, so it never changes. */
  slug: string;
  name: string;
  /** Written on the home after the number of fragrances. */
  text: string;
  home: Banner;
  page: Banner;
}

export interface CatalogBanner extends Banner {
  title: string;
  text: string;
}

/** What the site shows about the company. A field the team left empty is an empty string. */
export interface CatalogStore {
  legalName: string;
  cnpj: string;
  address: string;
  email: string;
  /** Digits with the country code, as WhatsApp links use them. */
  whatsapp: string;
  /** Whether the site sells online at all. A size still says if it can be bought. */
  selling: boolean;
  /** Whether there is a store, which serves the orders it has even while it does not sell. */
  open: boolean;
  /** In the test store nothing is charged or sent, and its pages say so. */
  test: boolean;
  /** Working days until an order can be picked up in Florianópolis. Null when that is not offered. */
  pickupDays: number | null;
  /** Null when no card is accepted. */
  cards: Cards | null;
  /** Whether customers can have an account. */
  accounts: boolean;
}

/** Answer of `GET /api/catalog`: only what is published. */
export interface Catalog {
  store: CatalogStore;
  /** By collection, and inside each one in the team's order. */
  products: CatalogProduct[];
  /** In the site's order, those without a candle included. */
  collections: CatalogCollection[];
  /** By place, such as `velas` for that section of the home. */
  banners: Record<string, CatalogBanner>;
}

const making = "Cera 100% vegetal de coco e soja, feita à mão em Florianópolis.";

/** What the page of a candle says of the candle, in paragraphs: the mood, and then what the team wrote. */
export function candleText({ mood, description }: Pick<CatalogProduct, "mood" | "description">) {
  const start = mood.trim().replace(/\.+$/, "");
  if (description) return [...(start ? [`${start}.`] : []), ...description.split("\n")];
  return [start ? `${start}. ${making}` : making];
}

/** `cerca de 40 horas` */
export const burnTime = (hours: number) => `cerca de ${hours} ${hours === 1 ? "hora" : "horas"}`;

/** The page of a candle, already with this size chosen. The CRM sends it to customers, so an older one must go on opening. */
export const sizePath = (slug: string, label: string) => `/velas/${slug}?${new URLSearchParams({ tamanho: slugify(label) })}`;

/** The size that an address asks for. None when the candle no longer has it, or when it could be another one: `Grande` and `Grande +`. */
export function sizeAsked({ sizes }: Pick<CatalogProduct, "sizes">, search: URLSearchParams) {
  const asked = search.get("tamanho");
  const [size, another] = sizes.filter(({ label }) => asked && slugify(label) === asked);
  return another ? undefined : size?.label;
}
