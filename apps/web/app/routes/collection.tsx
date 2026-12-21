import { data, type ShouldRevalidateFunctionArgs } from "react-router";
import styles from "../features/listing/listing.css?url";
import { ListingPage } from "../features/listing/listing-page";
import { sameList } from "../features/listing/same-list";
import { readSite } from "../features/site/catalog.server";
import { collectionPath, siteCollections } from "../features/site/collections";
import { siteLinks, siteMeta } from "../features/site/head";
import { NotFoundNotice, UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import type { Route } from "./+types/collection";

const find = (slug: string) => siteCollections.find((collection) => collection.slug === slug);

export async function loader({ params }: Route.LoaderArgs) {
  const site = await readSite();
  const status = !find(params.slug) ? 404 : site.state === "none" ? 503 : 200;
  return data(site, { status });
}

export const shouldRevalidate = (change: ShouldRevalidateFunctionArgs) => sameList(change);
export const links = () => siteLinks(styles);
export const meta = ({ loaderData, params }: Route.MetaArgs) => {
  const collection = find(params.slug);
  const name = collection?.name ?? "Velas";
  return siteMeta({
    origin: loaderData?.origin,
    title: `${name} · Velas Romantize`,
    description: `${collection ? `Coleção ${name}. ` : ""}Velas artesanais 100% vegetais, feitas à mão em Florianópolis.`,
    path: collection ? collectionPath(collection) : "/velas",
    image: collection && `/assets/placeholders/colecao-${collection.id === "rituais" ? "rituais" : "natal"}-wide.jpg`,
  });
};

export default function Page({ loaderData: site, params }: Route.ComponentProps) {
  const collection = find(params.slug);
  if (collection && site.state !== "none") return <ListingPage site={site} collection={collection} />;
  return (
    <SitePage site={site}>{collection ? <UnavailableNotice /> : <NotFoundNotice />}</SitePage>
  );
}
