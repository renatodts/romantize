import { type Banner, type CatalogBanner, type CatalogProduct, fragranceCount } from "@romantize/core";
import { bannerPhoto } from "../site/banner-photo.ts";
import type { SiteCatalog } from "../site/catalog-reader.ts";
import { collectionPath, openCollections } from "../site/collections.ts";
import { candlesForSale } from "../store/quick-buy.ts";

export interface HomeSection {
  id: string;
  name: string;
  text: string;
  photo: ReturnType<typeof bannerPhoto>;
  link?: { href: string; label: string };
  /** What can be bought from the photo. Empty while nothing in it is for sale. */
  forSale: CatalogProduct[];
}

const file = (name: string): Banner => ({
  wide: { src: `/assets/banners/${name}-wide.jpg`, width: 2400, height: 1350 },
  tall: { src: `/assets/banners/${name}-tall.jpg`, width: 1080, height: 1920 },
});

/** For a site that has not reached its API yet. Otherwise these come from the panel. */
const builtIn: Record<"velas" | "historia", CatalogBanner> = {
  velas: { title: "Todas as velas", text: "Feitas à mão com cera 100% vegetal", ...file("home-velas") },
  historia: { title: "Nossa história", text: "Não vendemos velas. Criamos pausas.", ...file("home-historia") },
};

/** The full-screen photos of the home: one per collection with candles, then the two fixed ones. */
export function homeSections(site: Pick<SiteCatalog, "products" | "collections" | "banners">): HomeSection[] {
  const collections = openCollections(site).map((collection): HomeSection => {
    const candles = site.products.filter((product) => product.collection === collection.id);
    return {
      id: `colecao-${collection.slug}`,
      name: collection.name,
      text: fragranceCount(candles.length, collection.text),
      photo: bannerPhoto(collection.home),
      link: { href: collectionPath(collection), label: "Ver a coleção" },
      forSale: candlesForSale(candles),
    };
  });
  const fixed = (place: keyof typeof builtIn): HomeSection => {
    const banner = site.banners[place] ?? builtIn[place];
    return { id: place, name: banner.title, text: banner.text, photo: bannerPhoto(banner), forSale: [] };
  };
  return [
    ...collections,
    { ...fixed("velas"), link: { href: "/velas", label: "Ver todas" } },
    { ...fixed("historia"), link: { href: "/nossa-historia", label: "Conhecer" } },
  ];
}
