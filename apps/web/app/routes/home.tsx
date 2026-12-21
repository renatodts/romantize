import { data } from "react-router";
import styles from "../features/home/home.css?url";
import { HomePage } from "../features/home/home-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/home";

export async function loader() {
  const site = await readSite();
  // Publishing waits for "fresh": the home that read its candles from the API just now.
  return data(site, { headers: { "X-Catalog": site.state } });
}

export const headers = ({ loaderHeaders }: Route.HeadersArgs) => loaderHeaders;
export const handle = { bodyId: "topo" };
export const links = () => siteLinks(styles);

export const meta = ({ loaderData }: Route.MetaArgs) => {
  const url = "https://romantize.com/";
  const store = loaderData?.store;
  return siteMeta({
    origin: loaderData?.origin,
    title: "Romantize Home · Velas artesanais",
    description:
      "Velas artesanais 100% vegetais feitas com intenção. Transforme o cotidiano em algo especial. Romantize seu dia.",
    path: "/",
    data: {
      "@type": "Store",
      name: "Romantize Home",
      description: "Velas artesanais 100% vegetais feitas à mão em Florianópolis.",
      url,
      image: new URL("/assets/hero.jpg", loaderData?.origin ?? url).href,
      address: {
        "@type": "PostalAddress",
        addressLocality: "Florianópolis",
        addressRegion: "SC",
        addressCountry: "BR",
      },
      sameAs: ["https://instagram.com/romantize.home"],
      ...(store && { telephone: `+${store.whatsapp}` }),
    },
  });
};

export default function Page({ loaderData }: Route.ComponentProps) {
  return <HomePage site={loaderData} />;
}
