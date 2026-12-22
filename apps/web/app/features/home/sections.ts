import { type Banner, type CatalogBanner, fragranceCount } from "@romantize/core";
import { bannerPhoto } from "../site/banner-photo.ts";
import type { SiteCatalog } from "../site/catalog-reader.ts";
import { collectionPath, openCollections } from "../site/collections.ts";

export interface HomeSection {
  id: string;
  name: string;
  text: string;
  photo: ReturnType<typeof bannerPhoto>;
  link?: { href: string; label: string };
}

const file = (name: string): Banner => ({
  wide: { src: `/assets/placeholders/${name}-wide.jpg`, width: 1920, height: 1080 },
  tall: { src: `/assets/placeholders/${name}-tall.jpg`, width: 1080, height: 1920 },
});

/** For a site that has not reached its API yet. Otherwise these come from the panel. */
const builtIn: Record<"velas" | "historia", CatalogBanner> = {
  velas: { title: "Todas as velas", text: "Feitas à mão com cera 100% vegetal", ...file("home-velas") },
  historia: { title: "Nossa história", text: "Não vendemos velas. Criamos pausas.", ...file("home-historia") },
};

/** The full-screen photos of the home: one per collection with candles, then the two fixed ones. */
export function homeSections(site: Pick<SiteCatalog, "products" | "collections" | "banners">): HomeSection[] {
  const collections = openCollections(site).map((collection): HomeSection => {
    const count = site.products.filter((product) => product.collection === collection.id).length;
    return {
      id: `colecao-${collection.slug}`,
      name: collection.name,
      text: fragranceCount(count, collection.text),
      photo: bannerPhoto(collection.home),
      link: { href: collectionPath(collection), label: "Ver a coleção" },
    };
  });
  const fixed = (place: keyof typeof builtIn): HomeSection => {
    const banner = site.banners[place] ?? builtIn[place];
    return { id: place, name: banner.title, text: banner.text, photo: bannerPhoto(banner) };
  };
  return [
    ...collections,
    { ...fixed("velas"), link: { href: "/velas", label: "Ver todas" } },
    { ...fixed("historia"), link: { href: "/nossa-historia", label: "Conhecer" } },
  ];
}
