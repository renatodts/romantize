import type { CatalogProduct } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { collectionPath, openCollections } from "./collections";
import { SidePanel, useSidePanel } from "./side-panel";

export const instagram = { url: "https://instagram.com/romantize.home", name: "@romantize.home" };

interface SiteHeaderProps {
  products: CatalogProduct[];
  /** The page opens with a photo marked `data-photo`, and the header lies over it. */
  overPhoto: boolean;
}

export function SiteHeader({ products, overPhoto }: SiteHeaderProps) {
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
      <a className="header-link" href="/velas">
        Todas as velas
      </a>
      <SidePanel panel={menu} title="Menu" side="left">
        <nav className="menu-links" aria-label="Menu">
          <a href="/velas">Todas as velas</a>
          {openCollections(products).map((collection) => (
            <a key={collection.id} href={collectionPath(collection)}>
              {collection.name}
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
