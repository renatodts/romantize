import type { Catalog } from "@romantize/core";
import type { LinkDescriptor, MetaDescriptor } from "react-router";
import { fontLinks } from "../../components/fonts";
import styles from "./home.css?url";

const url = "https://romantize.com/";
const photo = `${url}assets/hero.jpg`;
const title = "Romantize Home · Velas artesanais";

const store = {
  "@context": "https://schema.org",
  "@type": "Store",
  name: "Romantize Home",
  description: "Velas artesanais 100% vegetais feitas à mão em Florianópolis.",
  url,
  image: photo,
  address: {
    "@type": "PostalAddress",
    addressLocality: "Florianópolis",
    addressRegion: "SC",
    addressCountry: "BR",
  },
  sameAs: ["https://instagram.com/romantize.home"],
};

export function homeMeta(info: Catalog["store"] | null | undefined): MetaDescriptor[] {
  return [
    { name: "viewport", content: "width=device-width, initial-scale=1.0, viewport-fit=cover" },
    { title },
    {
      name: "description",
      content:
        "Velas artesanais 100% vegetais feitas com intenção. Transforme o cotidiano em algo especial. Romantize seu dia.",
    },
    { name: "author", content: "Romantize Home" },
    { name: "theme-color", content: "#EAE2D6" },
    { property: "og:title", content: title },
    {
      property: "og:description",
      content: "Beleza no ordinário. Velas artesanais vegetais para romantizar seu dia a dia.",
    },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "pt_BR" },
    { property: "og:url", content: url },
    { property: "og:image", content: photo },
    { property: "og:image:width", content: "1600" },
    { property: "og:image:height", content: "893" },
    {
      property: "og:image:alt",
      content:
        "Três velas Romantize — Doce Entardecer, Calma e Clara Manhã — sobre um tecido de tricô claro.",
    },
    { name: "twitter:card", content: "summary_large_image" },
    { tagName: "link", rel: "canonical", href: url },
    { "script:ld+json": info ? { ...store, telephone: `+${info.whatsapp}` } : store },
  ];
}

export function homeLinks(): LinkDescriptor[] {
  return [
    { rel: "icon", href: "/favicon.ico", sizes: "any" },
    { rel: "icon", href: "/assets/favicon.svg", type: "image/svg+xml" },
    { rel: "icon", href: "/assets/favicon-32.png", type: "image/png", sizes: "32x32" },
    { rel: "apple-touch-icon", href: "/assets/apple-touch-icon.png" },
    {
      rel: "preload",
      as: "image",
      href: "/assets/hero-atmosphere-tall.jpg",
      media: "(max-width: 879px)",
    },
    {
      rel: "preload",
      as: "image",
      href: "/assets/hero-atmosphere-wide.jpg",
      media: "(min-width: 880px)",
    },
    ...fontLinks("Cormorant+Garamond:ital,wght@0,400;0,500;1,400;1,500", "Jost:wght@300;400;500"),
    { rel: "stylesheet", href: styles },
  ];
}
