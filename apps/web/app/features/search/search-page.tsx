import type { CatalogProduct } from "@romantize/core";
import { CandleCard } from "../site/candle-card";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { maxLength, scents, searchCandles } from "./search";

export function SearchPage({ site, search }: { site: SiteCatalog; search: string }) {
  const found = searchCandles(site.products, search);
  return (
    <SitePage site={site}>
      <div className="search">
        <h1 className="only-read">Pesquisar</h1>
        <form className="search-form" action="/busca" role="search">
          <input
            type="search"
            name="q"
            aria-label="Nome, aroma ou momento"
            placeholder="Nome, aroma ou momento"
            defaultValue={search}
            maxLength={maxLength}
            autoComplete="off"
            enterKeyHint="search"
            // biome-ignore lint/a11y/noAutofocus: who opens this page came to type
            autoFocus={!search}
          />
          <button type="submit">Pesquisar</button>
        </form>
        {!search && <Scents products={site.products} />}
        {search && found.length > 0 && (
          <>
            <p className="search-count">
              {found.length === 1 ? "1 vela" : `${found.length} velas`} para “{search}”
            </p>
            <ul className="cards">
              {found.map((candle, index) => (
                <CandleCard key={candle.slug} candle={candle} eager={index < 4} />
              ))}
            </ul>
          </>
        )}
        {search && found.length === 0 && (
          <>
            <Notice title={`Nenhuma vela para “${search}”`} level="h2">
              <a className="button" href="/velas">
                Ver todas as velas
              </a>
            </Notice>
            <Scents products={site.products} />
          </>
        )}
      </div>
    </SitePage>
  );
}

function Scents({ products }: { products: CatalogProduct[] }) {
  const all = scents(products);
  if (all.length === 0) return null;
  return (
    <section className="scents" aria-labelledby="scents">
      <h2 id="scents">Procure por aroma</h2>
      <ul>
        {all.map((scent) => (
          <li key={scent}>
            <a href={`/busca?${new URLSearchParams({ q: scent })}`}>{scent}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
