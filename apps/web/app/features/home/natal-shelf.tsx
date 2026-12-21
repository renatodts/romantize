import { type CatalogProduct, formatPrice } from "@romantize/core";
import { Fragment } from "react";
import { candleQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { BellDivider, StarDivider } from "./natal-dividers";
import { shelfSummary } from "./shelf-copy";
import { SizeChoice, useSize } from "./size-choice";

/** Drawn between one candle and the next, in turns. */
const dividers = [StarDivider, BellDivider];

export function NatalShelf({ products }: { products: CatalogProduct[] }) {
  return (
    <section className="natal" id="natal" aria-labelledby="natal-titulo">
      <div className="wrap">
        <header className="natal-intro">
          <p className="eyebrow">2026</p>
          <h2 id="natal-titulo">
            Coleção de
            <br />
            Natal
          </h2>
          <p>{shelfSummary(products, "vidro de ")}</p>
        </header>

        <div className="natal-shelf">
          {products.map((product, index) => {
            const Divider = index < products.length - 1 && dividers[index % dividers.length];
            return (
              <Fragment key={product.slug}>
                <NatalCard product={product} />
                {Divider && <Divider />}
              </Fragment>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function NatalCard({ product }: { product: CatalogProduct }) {
  const { name, scent, sizes } = product;
  const { size, choose } = useSize(product);
  return (
    <article className="natal-card">
      <figure>
        <img {...size.photo} alt={size.photo.alt} loading="lazy" />
      </figure>
      <h3>{name}</h3>
      <p className="scent">{scent}</p>
      {sizes.length === 1 && <p className="natal-size">{size.label}</p>}
      <div className="buy">
        {sizes.length > 1 && <SizeChoice product={product} size={size} onChoose={choose} />}
        <p className="price">{formatPrice(size.priceCents)}</p>
        <WhatsappButton message={candleQuestion(name, size.label)}>Pedir no WhatsApp</WhatsappButton>
      </div>
    </article>
  );
}
