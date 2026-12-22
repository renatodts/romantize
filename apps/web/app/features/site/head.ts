import type { LinkDescriptor, MetaDescriptor } from "react-router";
import regular from "./fonts/palanquin-400.woff2?url";
import styles from "./site.css?url";

const site = "https://romantize.com";

interface PageHead {
  /** Where the images are served from. */
  origin?: string;
  title: string;
  description: string;
  path: string;
  image?: string;
  data?: Record<string, unknown>;
  /** Keeps the page out of searches. */
  hidden?: boolean;
}

export function siteMeta({ origin = site, title, description, path, image, data, hidden }: PageHead): MetaDescriptor[] {
  const photo = new URL(image ?? "/assets/hero.jpg", origin).href;
  return [
    { name: "viewport", content: "width=device-width, initial-scale=1.0, viewport-fit=cover" },
    { title },
    { name: "description", content: description },
    { name: "theme-color", content: "#FFFFFF" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:locale", content: "pt_BR" },
    { property: "og:url", content: site + path },
    { property: "og:image", content: photo },
    { name: "twitter:card", content: "summary_large_image" },
    { tagName: "link", rel: "canonical", href: site + path },
    ...(hidden ? [{ name: "robots", content: "noindex" }] : []),
    ...(data ? [{ "script:ld+json": { "@context": "https://schema.org", ...data } }] : []),
  ];
}

/** Links of a page of the site. Its own stylesheets come after the shared one. */
export function siteLinks(...pageStyles: string[]): LinkDescriptor[] {
  return [
    { rel: "icon", href: "/favicon.ico", sizes: "any" },
    { rel: "icon", href: "/assets/favicon.svg", type: "image/svg+xml" },
    { rel: "icon", href: "/assets/favicon-32.png", type: "image/png", sizes: "32x32" },
    { rel: "apple-touch-icon", href: "/assets/apple-touch-icon.png" },
    { rel: "preload", as: "font", href: regular, type: "font/woff2", crossOrigin: "anonymous" },
    ...[styles, ...pageStyles].map((href) => ({ rel: "stylesheet", href })),
  ];
}
