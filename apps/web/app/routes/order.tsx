import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { OrderPage } from "../features/store/order-page";
import styles from "../features/store/store.css?url";
import type { Route } from "./+types/order";

export async function loader({ params }: Route.LoaderArgs) {
  return { site: await readSite(), number: params.number };
}

export const links = () => siteLinks(styles);

export const meta = () =>
  siteMeta({ title: "Seu pedido · Romantize", description: "Pedido no site da Romantize.", path: "/pedidos", hidden: true });

export default function Page({ loaderData: { site, number } }: Route.ComponentProps) {
  return <OrderPage site={site} number={number} />;
}
