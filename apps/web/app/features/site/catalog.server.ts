import { type SiteCatalog, createCatalogReader } from "./catalog-reader";
import { byCollection } from "./collections";

// One reader for every page, so that when the API stops, all of them still have its last answer.
const readCatalog = createCatalogReader({
  url: `${process.env.API_URL ?? "http://localhost:3001"}/api/catalog`,
});

export interface SiteData extends SiteCatalog {
  /** The address that serves this page, where its images can be found. */
  origin: string;
}

export async function readSite(): Promise<SiteData> {
  const catalog = await readCatalog();
  return {
    ...catalog,
    products: byCollection(catalog.products),
    origin: new URL(process.env.SITE_URL || "https://romantize.com").origin,
  };
}
