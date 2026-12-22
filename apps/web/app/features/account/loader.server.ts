import { data } from "react-router";
import { readSite } from "../site/catalog.server";

export async function loader() {
  const site = await readSite();
  return data({ site }, { status: site.store === null ? 503 : site.store.accounts ? 200 : 404 });
}
