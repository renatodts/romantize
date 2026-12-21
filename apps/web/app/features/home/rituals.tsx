import type { CatalogProduct } from "@romantize/core";
import { RitualCard } from "./ritual-card";
import { orderHint, shelfSummary } from "./shelf-copy";

const moments = [
  "Com o café da manhã",
  "No banho ao fim do dia",
  "Durante a leitura",
  "Antes de dormir",
];

export function Rituals({ products }: { products: CatalogProduct[] }) {
  return (
    <section className="band" id="rituais">
      <div className="wrap">
        <header className="section-intro">
          <p className="eyebrow">Coleção</p>
          <h2>Pequenos Rituais</h2>
          <p>
            {shelfSummary(products)} {orderHint(products)}
          </p>
        </header>

        <div className="shelf">
          {products.map((product) => (
            <RitualCard key={product.slug} product={product} />
          ))}
        </div>

        <h3 className="moments-title">Quando acender?</h3>
        <ul className="moments">
          {moments.map((moment) => (
            <li key={moment}>{moment}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
