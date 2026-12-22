import { useEffect, useState } from "react";
import { BannerPicture } from "../site/banner-picture";
import type { SiteCatalog } from "../site/catalog-reader";
import { SidePanel, useSidePanel } from "../site/side-panel";
import { SitePage } from "../site/site-page";
import { QuickBuyList } from "../store/quick-buy-list";
import { useBag } from "../store/use-bag";
import { type HomeSection, homeSections } from "./sections";

export function HomePage({ site }: { site: SiteCatalog }) {
  const sections = homeSections(site);
  const current = useCurrent(sections);
  const lines = useBag(site);
  const panel = useSidePanel();
  const [buying, setBuying] = useState<HomeSection>();
  function buy(section: HomeSection) {
    setBuying(section);
    panel.open();
  }
  return (
    <SitePage site={site} overPhoto>
      <h1 className="only-read">Romantize Home, velas artesanais</h1>
      <div className="photos" data-photo>
        {sections.map((section, index) => (
          <PhotoSection
            key={section.id}
            section={section}
            first={index === 0}
            // Off until the page can answer, so that no press is lost.
            onBuy={lines ? () => buy(section) : undefined}
          />
        ))}
        <nav className="photo-index" aria-label="Nesta página">
          {sections.map(({ id, name }) => (
            <a key={id} href={`#${id}`} aria-current={id === current ? "true" : undefined}>
              {name}
            </a>
          ))}
        </nav>
      </div>
      {sections.some(({ forSale }) => forSale.length > 0) && (
        <SidePanel panel={panel} title={buying?.name ?? "Comprar"}>
          {buying && lines && <QuickBuyList key={buying.id} candles={buying.forSale} lines={lines} />}
        </SidePanel>
      )}
    </SitePage>
  );
}

interface PhotoSectionProps {
  section: HomeSection;
  first: boolean;
  onBuy: (() => void) | undefined;
}

function PhotoSection({ section, first, onBuy }: PhotoSectionProps) {
  const { id, name, text, photo, link, forSale } = section;
  return (
    <section className="photo-section" id={id} aria-labelledby={`${id}-name`}>
      <BannerPicture photo={photo} phone="(max-aspect-ratio: 4/5)" first={first} />
      <div className="photo-copy">
        <h2 id={`${id}-name`}>{name}</h2>
        {text && <p>{text}</p>}
        {link && (
          <a className="text-link" href={link.href} aria-label={`${link.label}: ${name}`}>
            {link.label}
          </a>
        )}
        {forSale.length > 0 && (
          <button type="button" className="text-link" aria-label={`Comprar: ${name}`} disabled={!onBuy} onClick={onBuy}>
            Comprar
          </button>
        )}
      </div>
    </section>
  );
}

/** The section in the middle of the screen. */
function useCurrent(sections: HomeSection[]) {
  const [current, setCurrent] = useState(sections[0]?.id);
  const ids = sections.map(({ id }) => id).join(" ");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) if (isIntersecting) setCurrent(target.id);
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const id of ids.split(" ")) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [ids]);
  return current;
}
