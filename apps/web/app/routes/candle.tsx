import { sizeAsked } from "@romantize/core";
import { data } from "react-router";
import { candleData, candleSummary, sizeOnShow } from "../features/candle/candle";
import styles from "../features/candle/candle.css?url";
import { CandlePage } from "../features/candle/candle-page";
import { readSite } from "../features/site/catalog.server";
import { candlePath } from "../features/site/collections";
import { siteLinks, siteMeta } from "../features/site/head";
import { NotFoundNotice, UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import bagStyles from "../features/store/bag.css?url";
import type { Route } from "./+types/candle";

export async function loader({ params, request }: Route.LoaderArgs) {
  const site = await readSite();
  const candle = site.products.find(({ slug }) => slug === params.slug) ?? null;
  // 503 tells a search engine to come back, where 404 would make it forget the candle.
  const status = candle ? 200 : site.state === "none" ? 503 : 404;
  const asked = candle ? sizeAsked(candle, new URL(request.url).searchParams) : undefined;
  return data({ site, candle, asked }, { status });
}

export const links = () => siteLinks(styles, bagStyles);

export const meta = ({ loaderData }: Route.MetaArgs) => {
  const { site, candle, asked } = loaderData ?? {};
  if (!site || !candle) {
    return siteMeta({ title: "Velas · Romantize", description: "Velas artesanais Romantize.", path: "/velas" });
  }
  const path = candlePath(candle);
  return siteMeta({
    origin: site.origin,
    title: `${[`Vela ${candle.name}`, candle.scent].filter(Boolean).join(", ")} · Romantize`,
    description: candleSummary(candle),
    path,
    image: sizeOnShow(candle, asked)?.photo.src,
    data: candleData(candle, `https://romantize.com${path}`, site.origin),
  });
};

export default function Page({ loaderData: { site, candle, asked } }: Route.ComponentProps) {
  if (candle) return <CandlePage site={site} candle={candle} asked={asked} />;
  return (
    <SitePage site={site}>{site.state === "none" ? <UnavailableNotice /> : <NotFoundNotice />}</SitePage>
  );
}
