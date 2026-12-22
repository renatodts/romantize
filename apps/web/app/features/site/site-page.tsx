import type { ReactNode } from "react";
import { SkipLink } from "../../components/skip-link";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton, WhatsappNumber } from "../../components/whatsapp-button";
import type { SiteCatalog } from "./catalog-reader";
import { CookieNotice } from "./cookie-notice";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

interface SitePageProps {
  site: SiteCatalog;
  overPhoto?: boolean;
  /** What the WhatsApp button in the corner asks about. */
  question?: string;
  /** The page has its own order button, which takes the corner's place on a phone. */
  hasOrder?: boolean;
  children: ReactNode;
}

/** The header, menu, footer and WhatsApp button around every page of the site. */
export function SitePage({ site, overPhoto = false, question = generalQuestion, hasOrder, children }: SitePageProps) {
  const { products, store } = site;
  return (
    <WhatsappNumber value={store?.whatsapp ?? null}>
      <SkipLink to="content" />
      <SiteHeader products={products} overPhoto={overPhoto} />
      <main id="content" tabIndex={-1} className={overPhoto ? undefined : "below-header"}>
        {children}
      </main>
      <SiteFooter products={products} store={store} />
      <WhatsappButton className={hasOrder ? "whatsapp-corner has-order" : "whatsapp-corner"} message={question}>
        WhatsApp
      </WhatsappButton>
      <CookieNotice />
    </WhatsappNumber>
  );
}
