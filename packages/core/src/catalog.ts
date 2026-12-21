/** The home's two shelves, in the order it shows them. */
export const collections = ["natal-2026", "rituais"] as const;

export type Collection = (typeof collections)[number];

export interface Photo {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface CatalogSize {
  label: string;
  priceCents: number;
  photo: Photo;
}

export interface CatalogProduct {
  slug: string;
  collection: Collection;
  name: string;
  scent: string;
  mood: string;
  sizes: CatalogSize[];
}

/** What the site shows about the company. A field the team left empty is an empty string. */
export interface CatalogStore {
  legalName: string;
  cnpj: string;
  address: string;
  email: string;
  /** Digits with the country code, as WhatsApp links use them. */
  whatsapp: string;
}

/** Answer of `GET /api/catalog`: only what is published. */
export interface Catalog {
  store: CatalogStore;
  products: CatalogProduct[];
}
