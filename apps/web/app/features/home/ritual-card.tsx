import { useState } from "react";
import { candleQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import type { Ritual, RitualSize } from "./products";

export function RitualCard({ ritual }: { ritual: Ritual }) {
  const { name, scent, mood, sizes } = ritual;
  // Nothing chosen yet: the large candle, with the photo's own description.
  const [chosen, setChosen] = useState<RitualSize | null>(null);
  const size = chosen ?? sizes.large;
  const alt = chosen ? `Vela ${name} de ${size.label}.` : ritual.alt;

  return (
    <article className="ritual">
      <figure>
        <img src={size.photo} alt={alt} width="1050" height="1400" loading="lazy" />
      </figure>
      <div className="ritual-copy">
        <h3>{name}</h3>
        <p className="scent">{scent}</p>
        <p className="mood">{mood}</p>
        <div className="buy">
          <div className="choice">
            <div className="sizes" role="group" aria-label={`Tamanho de ${name}`}>
              {[sizes.small, sizes.large].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={option === size}
                  onClick={() => setChosen(option)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className="price">{size.price}</p>
          </div>
          <WhatsappButton message={candleQuestion(name, size.label)}>Pedir no WhatsApp</WhatsappButton>
        </div>
      </div>
    </article>
  );
}
