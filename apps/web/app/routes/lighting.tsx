import styles from "../features/help/help.css?url";
import { LightingPage } from "../features/help/lighting-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/lighting";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Como acender · Romantize",
    description: "A primeira queima, o pavio, a hora de apagar e os cuidados para usar a sua vela com segurança.",
    path: "/como-acender",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <LightingPage site={loaderData} />;
}
