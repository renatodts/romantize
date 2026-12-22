import { useEffect, useRef, useState } from "react";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { candles, unitsOf } from "../store/bag";
import { useBag } from "../store/use-bag";
import type { SiteCatalog } from "./catalog-reader";
import { collectionPath, openCollections } from "./collections";
import { helpLinks } from "./help-links";
import { SidePanel, useSidePanel } from "./side-panel";

export const instagram = { url: "https://instagram.com/romantize.home", name: "@romantize.home" };

interface SiteHeaderProps {
  site: SiteCatalog;
  /** The page opens with a photo marked `data-photo`, and the header lies over it. */
  overPhoto: boolean;
}

export function SiteHeader({ site, overPhoto }: SiteHeaderProps) {
  const header = useRef<HTMLElement>(null);
  const menu = useSidePanel();
  const solid = useSolid(header, overPhoto);
  // Until the script runs the header scrolls away with its photo, because it could not turn white.
  const look = !overPhoto || solid ? "is-solid" : solid === false ? "is-clear" : "is-clear is-still";

  return (
    <header ref={header} className={`site-header ${look}`}>
      <button type="button" className="menu-button" aria-label="Abrir o menu" onClick={menu.open}>
        <span aria-hidden="true" />
      </button>
      <a className="wordmark" href="/">
        <img src="/assets/wordmark.svg" alt="Romantize" width="1131" height="345" />
      </a>
      <a className="search-link" href="/busca" aria-label="Pesquisar">
        <span>Pesquisar</span>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="7" />
          <path d="m16 16 5.5 5.5" />
        </svg>
      </a>
      <div className="header-links">
        <a href="/velas">Todas as velas</a>
        <a href="/ajuda">Ajuda</a>
        {hasAccounts(site) && (
          <a className="account-link" href="/conta">
            Conta
          </a>
        )}
      </div>
      {site.store?.selling && <BagLink site={site} />}
      <SidePanel panel={menu} title="Menu" side="left">
        <nav className="menu-links" aria-label="Menu">
          <a href="/velas">Todas as velas</a>
          {openCollections(site).map((collection) => (
            <a key={collection.id} href={collectionPath(collection)}>
              {collection.name}
            </a>
          ))}
          <a href="/nossa-historia">Nossa história</a>
        </nav>
        <nav className="menu-more" aria-label="Pesquisa e ajuda">
          {hasAccounts(site) && <a href="/conta">Minha conta</a>}
          <a href="/busca">Pesquisar</a>
          {helpLinks.map(({ href, name }) => (
            <a key={href} href={href}>
              {name}
            </a>
          ))}
        </nav>
        <div className="menu-contact">
          <WhatsappButton message={generalQuestion}>WhatsApp</WhatsappButton>
          <a href={instagram.url} rel="noopener noreferrer">
            Instagram
          </a>
        </div>
      </SidePanel>
    </header>
  );
}

/** An account is offered where one can buy. */
const hasAccounts = ({ store }: SiteCatalog) => Boolean(store?.selling && store.accounts);

function BagLink({ site }: { site: SiteCatalog }) {
  const lines = useBag(site);
  const units = lines && unitsOf(lines);
  return (
    <a className="bag-link" href="/sacola" aria-label={units === null ? "Sacola" : `Sacola, ${candles(units)}`}>
      <span className="bag-word">Sacola</span>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M4.5 8.5h15l1 12h-17zM8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5" />
      </svg>
      {units !== null && <span className="bag-units">{units}</span>}
    </a>
  );
}

/** Whether the header has left the photo. Undefined until the script runs. */
function useSolid(header: { current: HTMLElement | null }, overPhoto: boolean) {
  const [solid, setSolid] = useState<boolean>();
  useEffect(() => {
    const photo = overPhoto && document.querySelector("[data-photo]");
    if (!photo) return;
    const sync = () => setSolid(photo.getBoundingClientRect().bottom < (header.current?.offsetHeight ?? 0));
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [header, overPhoto]);
  return solid;
}
