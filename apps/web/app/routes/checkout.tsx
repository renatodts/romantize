import { data } from "react-router";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import bagStyles from "../features/store/bag.css?url";
import { CheckoutPage } from "../features/store/checkout-page";
import { ClosedNotice } from "../features/store/closed-notice";
import styles from "../features/store/store.css?url";
import type { Route } from "./+types/checkout";

export async function loader() {
  const site = await readSite();
  return data({ site }, { status: site.state === "none" ? 503 : site.store?.selling ? 200 : 404 });
}

export const links = () => siteLinks(bagStyles, styles);

export const meta = () =>
  siteMeta({ title: "Sua compra · Romantize", description: "Compra no site da Romantize.", path: "/checkout", hidden: true });

export default function Page({ loaderData: { site } }: Route.ComponentProps) {
  if (site.state !== "none" && site.store?.selling) return <CheckoutPage site={site} />;
  return (
    <SitePage site={site} isPurchase>
      {site.state === "none" ? <UnavailableNotice /> : <ClosedNotice />}
    </SitePage>
  );
}
