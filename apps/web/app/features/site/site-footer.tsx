import { type Catalog, type CatalogProduct, formatWhatsapp } from "@romantize/core";
import { Logo } from "../../components/logo";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { collectionPath, openCollections } from "./collections";
import { instagram } from "./site-header";

interface SiteFooterProps {
  products: CatalogProduct[];
  store: Catalog["store"] | null;
}

export function SiteFooter({ products, store }: SiteFooterProps) {
  const company = [store?.legalName, store?.cnpj && `CNPJ ${store.cnpj}`, store?.address].filter(Boolean);
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <Logo className="footer-logo" src="/assets/logo.svg" />
        <nav aria-labelledby="footer-candles">
          <h2 id="footer-candles">Velas</h2>
          <a href="/velas">Todas as velas</a>
          {openCollections(products).map((collection) => (
            <a key={collection.id} href={collectionPath(collection)}>
              {collection.name}
            </a>
          ))}
        </nav>
        <div>
          <h2>Atendimento</h2>
          {store && (
            <WhatsappButton message={generalQuestion}>WhatsApp {formatWhatsapp(store.whatsapp)}</WhatsappButton>
          )}
          <a href={instagram.url} rel="noopener noreferrer">
            {instagram.name}
          </a>
          {store?.email && <a href={`mailto:${store.email}`}>{store.email}</a>}
        </div>
        <div>
          <h2>Romantize Home</h2>
          <p>Velas artesanais, 100% vegetais, feitas à mão em Florianópolis.</p>
          <p>Enviamos para todo o Brasil.</p>
        </div>
      </div>
      {company.length > 0 && <p className="footer-company">{company.join(" · ")}</p>}
    </footer>
  );
}
