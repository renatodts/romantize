import styles from "../features/help/help.css?url";
import { PrivacyPage } from "../features/help/privacy-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/privacy";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Privacidade · Romantize",
    description: "Quais dados o site da Romantize usa, para quê, e como você decide sobre eles.",
    path: "/privacidade",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <PrivacyPage site={loaderData} />;
}
