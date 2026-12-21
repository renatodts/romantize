import { type Catalog, formatWhatsapp } from "@romantize/core";
import { generalQuestion, whatsappUrl } from "../../components/whatsapp";

export function SiteFooter({ store }: { store: Catalog["store"] | null }) {
  const company = store && [store.legalName, store.cnpj && `CNPJ ${store.cnpj}`].filter(Boolean).join(" · ");
  return (
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <p>Romantize Home</p>
        <p>Florianópolis, SC · Velas artesanais</p>
        {store && (
          <p>
            <a href={whatsappUrl(store.whatsapp, generalQuestion)}>{formatWhatsapp(store.whatsapp)}</a>
          </p>
        )}
      </div>
      {store && (company || store.address || store.email) && (
        <div className="wrap footer-company">
          {company && <p>{company}</p>}
          {store.address && <p>{store.address}</p>}
          {store.email && (
            <p>
              <a href={`mailto:${store.email}`}>{store.email}</a>
            </p>
          )}
        </div>
      )}
    </footer>
  );
}
