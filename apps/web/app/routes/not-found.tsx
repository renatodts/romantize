import { data } from "react-router";
import { readSite } from "../features/site/catalog.server";
import { siteLinks } from "../features/site/head";
import { NotFoundNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import type { Route } from "./+types/not-found";

export const loader = async () => data(await readSite(), { status: 404 });
export const links = () => siteLinks();
export const meta = () => [
  { name: "viewport", content: "width=device-width, initial-scale=1.0" },
  { title: "Página não encontrada · Romantize" },
];

export default function Page({ loaderData }: Route.ComponentProps) {
  return (
    <SitePage site={loaderData}>
      <NotFoundNotice />
    </SitePage>
  );
}
