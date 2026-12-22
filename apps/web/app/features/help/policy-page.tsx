import type { ReactNode } from "react";
import type { SiteCatalog } from "../site/catalog-reader";
import { SitePage } from "../site/site-page";

interface PolicyPageProps {
  site: SiteCatalog;
  title: string;
  children: ReactNode;
}

/** A page of plain text. All of them wait for the owner's review: docs/dev/copy-todo.md. */
export function PolicyPage({ site, title, children }: PolicyPageProps) {
  return (
    <SitePage site={site}>
      <article className="policy">
        <h1>{title}</h1>
        <p className="draft">Texto provisório, em revisão.</p>
        {children}
      </article>
    </SitePage>
  );
}

/** Who answers for the store, with only what the team filled in. */
export function Company({ store }: Pick<SiteCatalog, "store">) {
  const lines = [store?.legalName, store?.cnpj && `CNPJ ${store.cnpj}`, store?.address].filter(Boolean);
  return (
    <p>
      Romantize Home, Florianópolis, SC.
      {lines.length > 0 && ` ${lines.join(" · ")}.`}
      {store?.email && (
        <>
          {" "}
          E-mail: <a href={`mailto:${store.email}`}>{store.email}</a>.
        </>
      )}
    </p>
  );
}
