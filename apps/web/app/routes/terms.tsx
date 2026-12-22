import styles from "../features/help/help.css?url";
import { TermsPage } from "../features/help/terms-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/terms";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Termos · Romantize",
    description: "Como funcionam o site e os pedidos da Romantize.",
    path: "/termos",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <TermsPage site={loaderData} />;
}
