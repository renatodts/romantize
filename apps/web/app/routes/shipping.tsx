import styles from "../features/help/help.css?url";
import { ShippingPage } from "../features/help/shipping-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/shipping";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Envio e trocas · Romantize",
    description: "Como enviamos as velas Romantize para todo o Brasil, e o que fazer se você desistir ou se algo chegar com problema.",
    path: "/envio-e-trocas",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ShippingPage site={loaderData} />;
}
