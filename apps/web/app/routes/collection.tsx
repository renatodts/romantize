import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import styles from "../features/listing/listing.css?url";
import { ListingPage } from "../features/listing/listing-page";
import { sameList } from "../features/listing/same-list";
import { readSite } from "../features/site/catalog.server";
import { bannerPhoto } from "../features/site/banner-photo";
import { collectionPath } from "../features/site/collections";
import { siteLinks, siteMeta } from "../features/site/head";
import { NotFoundNotice, UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import type { Route } from "./+types/collection";

export async function loader({ params }: Route.LoaderArgs) {
  const site = await readSite();
  const collection = site.collections.find(({ slug }) => slug === params.slug) ?? null;
  const status = collection ? 200 : site.state === "none" ? 503 : 404;
  return data({ site, collection }, { status });
}

export const shouldRevalidate = (change: ShouldRevalidateFunctionArgs) => sameList(change);
export const links = () => siteLinks(styles);
export const meta = ({ loaderData }: Route.MetaArgs) => {
  const { site, collection } = loaderData ?? {};
  const name = collection?.name ?? "Velas";
  return siteMeta({
    origin: site?.origin,
    title: `${name} · Velas Romantize`,
    description: `${collection ? `Coleção ${name}. ` : ""}Velas artesanais 100% vegetais, feitas à mão em Florianópolis.`,
    path: collection ? collectionPath(collection) : "/velas",
    image: (collection && bannerPhoto(collection.page, collection.home)?.wide.src) ?? undefined,
  });
};

export default function Page({ loaderData: { site, collection } }: Route.ComponentProps) {
  if (collection) return <ListingPage site={site} collection={collection} />;
  return (
    <SitePage site={site}>{site.state === "none" ? <UnavailableNotice /> : <NotFoundNotice />}</SitePage>
  );
}
