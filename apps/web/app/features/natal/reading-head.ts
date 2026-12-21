import type { LinkDescriptor, MetaDescriptor } from "react-router";
import { fontLinks } from "../../components/fonts";
import contactStyles from "./contact-dialog.css?url";
import { type Reading, readingAsset, readingPath } from "./reading";
import readingStyles from "./reading.css?url";

export function readingMeta({ slug, name, description, themeColor }: Reading): MetaDescriptor[] {
  const title = `${name} · Coleção de Natal · Romantize`;
  const url = `https://romantize.com${readingPath(slug)}`;
  return [
    { name: "viewport", content: "width=device-width, initial-scale=1.0" },
    { title },
    { name: "description", content: description },
    { name: "author", content: "Romantize Home" },
    { name: "theme-color", content: themeColor },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "pt_BR" },
    { property: "og:url", content: url },
    { name: "twitter:card", content: "summary" },
    { tagName: "link", rel: "canonical", href: url },
  ];
}

export function readingLinks({ slug }: Reading, candleStyles: string): LinkDescriptor[] {
  return [
    { rel: "icon", href: readingAsset(slug, "favicon.svg"), type: "image/svg+xml" },
    ...fontLinks("Cormorant+Garamond:ital,wght@0,500;1,500", "Jost:wght@400;500"),
    { rel: "stylesheet", href: readingStyles },
    { rel: "stylesheet", href: candleStyles },
    { rel: "stylesheet", href: contactStyles },
  ];
}
