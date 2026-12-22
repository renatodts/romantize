import { data } from "react-router";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import styles from "../features/store/bag.css?url";
import { BagPage } from "../features/store/bag-page";
import { ClosedNotice } from "../features/store/closed-notice";
import type { Route } from "./+types/bag";

export async function loader() {
  const site = await readSite();
  return data({ site }, { status: site.state === "none" ? 503 : site.store?.selling ? 200 : 404 });
}

export const links = () => siteLinks(styles);

export const meta = () =>
  siteMeta({ title: "Sua sacola · Romantize", description: "Sacola do site da Romantize.", path: "/sacola", hidden: true });

export default function Page({ loaderData: { site } }: Route.ComponentProps) {
  if (site.state !== "none" && site.store?.selling) return <BagPage site={site} />;
  return (
    <SitePage site={site} isPurchase>
      {site.state === "none" ? <UnavailableNotice /> : <ClosedNotice />}
    </SitePage>
  );
}
