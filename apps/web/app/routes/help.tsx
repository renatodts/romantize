import styles from "../features/help/help.css?url";
import { HelpPage } from "../features/help/help-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/help";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Ajuda · Romantize",
    description: "Dúvidas sobre pedidos, envio e as velas Romantize.",
    path: "/ajuda",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <HelpPage site={loaderData} />;
}
