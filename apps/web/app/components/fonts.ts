import type { LinkDescriptor } from "react-router";

/** Links for Google Fonts families, written as the `family` values of its CSS API. */
export function fontLinks(...families: string[]): LinkDescriptor[] {
  const query = families.map((family) => `family=${family}`).join("&");
  return [
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
    { rel: "stylesheet", href: `https://fonts.googleapis.com/css2?${query}&display=swap` },
  ];
}
