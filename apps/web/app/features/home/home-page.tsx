import { SkipLink } from "../../components/skip-link";
import { WhatsappNumber } from "../../components/whatsapp-button";
import type { HomeData } from "./catalog-reader";
import { Closing } from "./closing";
import { Hero } from "./hero";
import { House } from "./house";
import { NatalShelf } from "./natal-shelf";
import { Rituals } from "./rituals";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function HomePage({ products, store }: HomeData) {
  const natal = products.filter((product) => product.collection === "natal-2026");
  const rituals = products.filter((product) => product.collection === "rituais");
  const shelf = rituals.length
    ? { href: "#rituais", label: "Ver os rituais" }
    : natal.length
      ? { href: "#natal", label: "Ver as velas de Natal" }
      : undefined;

  return (
    <WhatsappNumber value={store?.whatsapp ?? null}>
      <SkipLink to="content" />
      <SiteHeader natal={natal.length > 0} rituals={rituals.length > 0} />
      <main id="content" tabIndex={-1}>
        <Hero shelf={shelf} />
        <House />
        {natal.length > 0 && <NatalShelf products={natal} />}
        {rituals.length > 0 && <Rituals products={rituals} />}
        <Closing />
      </main>
      <SiteFooter store={store} />
    </WhatsappNumber>
  );
}
