import type { CatalogProduct } from "@romantize/core";
import { collectionPath, openCollections } from "../site/collections.ts";

export interface HomeSection {
  id: string;
  name: string;
  text: string;
  /** Placeholder photos: docs/dev/banners-todo.md. */
  photo: string;
  link?: { href: string; label: string };
}

const words = ["", "Uma", "Duas", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"];

const collectionCopy = {
  rituais: { id: "rituais", photo: "home-rituais", ending: "para desacelerar" },
  "natal-2026": { id: "natal", photo: "home-natal", ending: "para celebrar" },
};

/** The full-screen photos of the home: one per collection with candles, then the two fixed ones. */
export function homeSections(products: CatalogProduct[]): HomeSection[] {
  const collections = openCollections(products).map((collection) => {
    const { id, photo, ending } = collectionCopy[collection.id];
    const count = products.filter((product) => product.collection === collection.id).length;
    return {
      id,
      name: collection.name,
      text: `${words[count] ?? count} ${count === 1 ? "fragrância" : "fragrâncias"} ${ending}`,
      photo,
      link: { href: collectionPath(collection), label: "Ver a coleção" },
    };
  });
  return [
    ...collections,
    {
      id: "velas",
      name: "Todas as velas",
      text: "Feitas à mão com cera 100% vegetal",
      photo: "home-velas",
      link: { href: "/velas", label: "Ver todas" },
    },
    {
      id: "historia",
      name: "Nossa história",
      text: "Não vendemos velas. Criamos pausas.",
      photo: "home-historia",
      link: { href: "/nossa-historia", label: "Conhecer" },
    },
  ];
}
