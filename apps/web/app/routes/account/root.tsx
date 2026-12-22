import { Outlet } from "react-router";
import styles from "../../features/account/account.css?url";
import { AccountFrame } from "../../features/account/account-page";
import { siteLinks, siteMeta } from "../../features/site/head";
import bagStyles from "../../features/store/bag.css?url";
import storeStyles from "../../features/store/store.css?url";
import type { Route } from "./+types/root";

export { loader } from "../../features/account/loader.server";

export const links = () => siteLinks(bagStyles, storeStyles, styles);

export const meta = () =>
  siteMeta({ title: "Sua conta · Romantize", description: "Conta no site da Romantize.", path: "/conta", hidden: true });

export default function Root({ loaderData: { site } }: Route.ComponentProps) {
  return (
    <AccountFrame site={site}>
      <Outlet context={site} />
    </AccountFrame>
  );
}
