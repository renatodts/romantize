import { data } from "react-router";
import { generalQuestion } from "../components/whatsapp";
import { WhatsappButton } from "../components/whatsapp-button";
import { readSite } from "../features/site/catalog.server";
import { siteLinks, siteMeta } from "../features/site/head";
import { Notice, UnavailableNotice } from "../features/site/notice";
import { SitePage } from "../features/site/site-page";
import { CheckoutPage } from "../features/store/checkout-page";
import styles from "../features/store/store.css?url";
import type { Route } from "./+types/checkout";

export async function loader({ request }: Route.LoaderArgs) {
  const site = await readSite();
  const item = new URL(request.url).searchParams.get("item");
  const candle = site.products.find(({ sizes }) => sizes.some(({ id }) => id === item));
  const size = candle?.sizes.find(({ id }) => id === item);
  const bought = candle && size?.sale === "open" ? { candle, size } : null;
  const status = bought ? 200 : site.state === "none" ? 503 : 404;
  return data({ site, bought, soldOut: size?.sale === "sold_out" }, { status });
}

export const links = () => siteLinks(styles);

export const meta = () =>
  siteMeta({ title: "Sua compra · Romantize", description: "Compra no site da Romantize.", path: "/checkout", hidden: true });

export default function Page({ loaderData: { site, bought, soldOut } }: Route.ComponentProps) {
  if (bought) return <CheckoutPage site={site} {...bought} />;
  return (
    <SitePage site={site} isPurchase>
      {site.state === "none" ? (
        <UnavailableNotice />
      ) : (
        <Notice title={soldOut ? "Esta vela esgotou" : "Esta vela não está à venda pelo site"}>
          <p>Escolha outra vela, ou fale com a gente.</p>
          <a className="button" href="/velas">
            Ver todas as velas
          </a>
          <WhatsappButton className="text-link" message={generalQuestion}>
            Falar no WhatsApp
          </WhatsappButton>
        </Notice>
      )}
    </SitePage>
  );
}
