import { data } from "react-router";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import bagStyles from "../features/store/bag.css?url";
import { SalePage } from "../features/store/sale-page";
import styles from "../features/store/store.css?url";
import type { Route } from "./+types/sale";

export async function loader({ params }: Route.LoaderArgs) {
  const site = await readSite();
  return data({ site, id: params.id }, { status: site.state === "none" ? 503 : 200 });
}

export const links = () => siteLinks(bagStyles, styles);

export const meta = () =>
  siteMeta({ title: "Sua compra · Romantize", description: "Compra no site da Romantize.", path: "/venda", hidden: true });

export default function Page({ loaderData: { site, id } }: Route.ComponentProps) {
  // The sale itself says whether it can go on: one that was paid does, even while the site sells nothing.
  if (site.state !== "none") return <SalePage site={site} id={id} />;
  return (
    <SitePage site={site} isPurchase>
      <UnavailableNotice />
    </SitePage>
  );
}
