import type { CatalogCollection, CatalogProduct } from "@romantize/core";
import { Link, useSearchParams } from "react-router";
import { bannerPhoto } from "../site/banner-photo";
import { BannerPicture } from "../site/banner-picture";
import { CandleCard } from "../site/candle-card";
import type { SiteCatalog } from "../site/catalog-reader";
import { collectionPath, openCollections } from "../site/collections";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { FilterPanel } from "./filter-panel";
import { currentView, filterGroups, listCandles, withChoice, withoutCollection, withoutFilters } from "./listing";
import { OrderChoice } from "./order-choice";

interface ListingPageProps {
  site: SiteCatalog;
  /** Without one, the page lists every candle. */
  collection?: CatalogCollection;
}

export function ListingPage({ site, collection }: ListingPageProps) {
  const candles = collection
    ? site.products.filter((product) => product.collection === collection.id)
    : site.products;
  return (
    <SitePage site={site} overPhoto={!!collection}>
      {collection && <CollectionBanner collection={collection} />}
      <div className="listing">
        {!collection && <h1 className="only-read">Todas as velas</h1>}
        {candles.length > 0 ? (
          <Candles candles={candles} collection={collection} site={site} />
        ) : (
          <Notice title="Nenhuma vela por aqui agora" level={collection ? "h2" : "h1"}>
            {site.products.length > 0 && (
              <a className="button" href="/velas">
                Ver todas as velas
              </a>
            )}
          </Notice>
        )}
      </div>
    </SitePage>
  );
}

function CollectionBanner({ collection }: { collection: CatalogCollection }) {
  return (
    <header className="banner" data-photo>
      <BannerPicture photo={bannerPhoto(collection.page, collection.home)} phone="(max-width: 47.99em)" first />
      <h1>{collection.name}</h1>
    </header>
  );
}

interface CandlesProps {
  candles: CatalogProduct[];
  collection?: CatalogCollection;
  site: SiteCatalog;
}

function Candles({ candles, collection, site }: CandlesProps) {
  const [address] = useSearchParams();
  const search = collection ? withoutCollection(address) : address;
  const view = currentView(search);
  const found = listCandles(candles, search);
  return (
    <>
      <div className="tools">
        <ViewChoice className="views-wide" views={[1, 2, 3]} view={view} search={search} />
        <ViewChoice className="views-phone" views={[1, 2]} view={view === 1 ? 1 : 2} search={search} />
        <FilterPanel candles={candles} groups={filterGroups(candles)} search={search} />
        <OrderChoice search={search} />
      </div>
      <nav className="tabs" aria-label="Coleções">
        <a href="/velas" aria-current={collection ? undefined : "page"}>
          Ver tudo
        </a>
        {openCollections(site).map((other) => (
          <a key={other.id} href={collectionPath(other)} aria-current={other.id === collection?.id ? "page" : undefined}>
            {other.name}
          </a>
        ))}
      </nav>
      <p className="only-read" role="status">
        {found.length === 1 ? "1 vela" : `${found.length} velas`}
      </p>
      {found.length > 0 ? (
        <ul className={`cards view-${view}`}>
          {found.map((candle, index) => (
            <CandleCard key={candle.slug} candle={candle} eager={index < 4} />
          ))}
        </ul>
      ) : (
        <Notice title="Nenhuma vela com esses filtros" level="h2">
          <Link className="button" to={withoutFilters(search)}>
            Limpar filtros
          </Link>
        </Notice>
      )}
    </>
  );
}

interface ViewChoiceProps {
  className: string;
  views: number[];
  view: number;
  search: URLSearchParams;
}

/** How many candles fit in a row. A phone has room for two views, so it gets its own choice. */
function ViewChoice({ className, views, view, search }: ViewChoiceProps) {
  return (
    <div className={`views ${className}`} role="group" aria-label="Vista">
      <span aria-hidden="true">Vista</span>
      {views.map((option) => (
        <Link
          key={option}
          to={withChoice(search, "vista", option === 3 ? "" : String(option))}
          aria-label={`Vista ${option}`}
          aria-current={option === view ? "true" : undefined}
        >
          {option}
        </Link>
      ))}
    </div>
  );
}
