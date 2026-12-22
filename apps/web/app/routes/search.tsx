import { data } from "react-router";
import listStyles from "../features/listing/listing.css?url";
import { readSearch } from "../features/search/search";
import styles from "../features/search/search.css?url";
import { SearchPage } from "../features/search/search-page";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import type { Route } from "./+types/search";

export async function loader({ request }: Route.LoaderArgs) {
  const site = await readSite();
  return data({ site, search: readSearch(request.url) }, { status: site.state === "none" ? 503 : 200 });
}

export const links = () => siteLinks(listStyles, styles);
export const meta = ({ loaderData }: Route.MetaArgs) => [
  ...siteMeta({
    origin: loaderData?.site.origin,
    title: "Pesquisar · Romantize",
    description: "Encontre a sua vela por nome, aroma ou momento.",
    path: "/busca",
  }),
  // Anyone can make up a search, so none of them belongs in a search engine.
  ...(loaderData?.search ? [{ name: "robots", content: "noindex" }] : []),
];

export default function Page({ loaderData: { site, search } }: Route.ComponentProps) {
  if (site.state !== "none") return <SearchPage site={site} search={search} />;
  return (
    <SitePage site={site}>
      <UnavailableNotice />
    </SitePage>
  );
}
