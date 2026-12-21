import { data } from "react-router";
import { createCatalogReader } from "../features/home/catalog-reader";
import { homeLinks, homeMeta } from "../features/home/home-head";
import { HomePage } from "../features/home/home-page";
import type { Route } from "./+types/home";

const readCatalog = createCatalogReader({
  url: `${process.env.API_URL ?? "http://localhost:3001"}/api/catalog`,
});

export async function loader() {
  const home = await readCatalog();
  return data(home, { headers: { "X-Catalog": home.state } });
}

export const headers = ({ loaderHeaders }: Route.HeadersArgs) => loaderHeaders;
export const handle = { bodyId: "topo" };
export const meta = ({ loaderData }: Route.MetaArgs) => homeMeta(loaderData?.store);
export const links = homeLinks;

export default function Page({ loaderData }: Route.ComponentProps) {
  return <HomePage {...loaderData} />;
}
