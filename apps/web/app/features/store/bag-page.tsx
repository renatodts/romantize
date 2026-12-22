import type { SiteCatalog } from "../site/catalog-reader";
import { SitePage } from "../site/site-page";
import { BagContents } from "./bag-contents";
import { TestNotice } from "./test-notice";
import { useBag } from "./use-bag";

export function BagPage({ site }: { site: SiteCatalog }) {
  const lines = useBag(site);
  return (
    <SitePage site={site} isPurchase>
      <div className="bag-page">
        <h1>Sua sacola</h1>
        {site.store?.test && <TestNotice />}
        <noscript>
          <p>Para comprar pelo site, ligue o JavaScript do navegador. Se preferir, peça pelo WhatsApp.</p>
        </noscript>
        {lines && <BagContents lines={lines} pickup={site.store?.pickupDays != null} />}
      </div>
    </SitePage>
  );
}
