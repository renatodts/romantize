import styles from "../features/brand/story.css?url";
import { StoryPage } from "../features/brand/story-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import type { Route } from "./+types/story";

export const loader = () => readSite();
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Nossa história · Romantize",
    description: "Não vendemos velas. Criamos pausas. Conheça a Romantize, velas artesanais feitas à mão em Florianópolis.",
    path: "/nossa-historia",
  });

export default function Page({ loaderData }: Route.ComponentProps) {
  return <StoryPage site={loaderData} />;
}
