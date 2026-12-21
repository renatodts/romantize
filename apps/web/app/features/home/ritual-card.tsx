import { type CatalogProduct, formatPrice } from "@romantize/core";
import { candleQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { SizeChoice, useSize } from "./size-choice";

export function RitualCard({ product }: { product: CatalogProduct }) {
  const { name, scent, mood } = product;
  const { size, choose } = useSize(product);

  return (
    <article className="ritual">
      <figure>
        <img {...size.photo} alt={size.photo.alt} loading="lazy" />
      </figure>
      <div className="ritual-copy">
        <h3>{name}</h3>
        <p className="scent">{scent}</p>
        <p className="mood">{mood}</p>
        <div className="buy">
          <div className="choice">
            <SizeChoice product={product} size={size} onChoose={choose} />
            <p className="price">{formatPrice(size.priceCents)}</p>
          </div>
          <WhatsappButton message={candleQuestion(name, size.label)}>Pedir no WhatsApp</WhatsappButton>
        </div>
      </div>
    </article>
  );
}
