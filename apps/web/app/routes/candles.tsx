import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import styles from "../features/listing/listing.css?url";
import { ListingPage } from "../features/listing/listing-page";
import { sameList } from "../features/listing/same-list";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import type { Route } from "./+types/candles";

export async function loader() {
  const site = await readSite();
  return data(site, { status: site.state === "none" ? 503 : 200 });
}

export const shouldRevalidate = (change: ShouldRevalidateFunctionArgs) => sameList(change);
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) =>
  siteMeta({
    origin: loaderData?.origin,
    title: "Todas as velas · Romantize",
    description: "Velas artesanais 100% vegetais, feitas à mão em Florianópolis. Enviamos para todo o Brasil.",
    path: "/velas",
  });

export default function Page({ loaderData: site }: Route.ComponentProps) {
  if (site.state !== "none") return <ListingPage site={site} />;
  return (
    <SitePage site={site}>
      <UnavailableNotice />
    </SitePage>
  );
}
