import { useEffect, useState } from "react";
import type { SiteCatalog } from "../site/catalog-reader";
import { SitePage } from "../site/site-page";
import { type HomeSection, homeSections } from "./sections";

export function HomePage({ site }: { site: SiteCatalog }) {
  const sections = homeSections(site.products);
  const current = useCurrent(sections);
  return (
    <SitePage site={site} overPhoto>
      <h1 className="only-read">Romantize Home, velas artesanais</h1>
      <div className="photos" data-photo>
        {sections.map((section, index) => (
          <PhotoSection key={section.id} section={section} first={index === 0} />
        ))}
        <nav className="photo-index" aria-label="Nesta página">
          {sections.map(({ id, name }) => (
            <a key={id} href={`#${id}`} data-name={name} aria-current={id === current ? "true" : undefined}>
              {name}
            </a>
          ))}
        </nav>
      </div>
    </SitePage>
  );
}

function PhotoSection({ section, first }: { section: HomeSection; first: boolean }) {
  const { id, name, text, photo, link } = section;
  const file = (shape: string) => `/assets/placeholders/${photo}-${shape}.jpg`;
  return (
    <section className="photo-section" id={id} aria-labelledby={`${id}-name`}>
      <picture>
        <source media="(max-aspect-ratio: 4/5)" srcSet={file("tall")} width="1080" height="1920" />
        <img
          src={file("wide")}
          alt=""
          width="1920"
          height="1080"
          loading={first ? "eager" : "lazy"}
          fetchPriority={first ? "high" : undefined}
        />
      </picture>
      <div className="photo-copy">
        <h2 id={`${id}-name`}>{name}</h2>
        <p>{text}</p>
        {link && (
          <a className="text-link" href={link.href} aria-label={`${link.label}: ${name}`}>
            {link.label}
          </a>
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
