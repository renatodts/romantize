import { Fragment } from "react";
import { candleQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { BellDivider, StarDivider } from "./natal-dividers";
import { type NatalCandle, natalCandles } from "./products";

/** Drawn between one candle and the next. */
const dividers = [StarDivider, BellDivider];

export function NatalShelf() {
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
          <p>Três fragrâncias, em vidro de 150 g.</p>
        </header>

        <div className="natal-shelf">
          {natalCandles.map((candle, index) => {
            const Divider = dividers[index];
            return (
              <Fragment key={candle.name}>
                <NatalCard candle={candle} />
                {Divider && <Divider />}
              </Fragment>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function NatalCard({ candle }: { candle: NatalCandle }) {
  const { name, scent, size, price, photo } = candle;
  return (
    <article className="natal-card">
      <figure>
        <img {...photo} alt={photo.alt} loading="lazy" />
      </figure>
      <h3>{name}</h3>
      <p className="scent">{scent}</p>
      <p className="natal-size">{size}</p>
      <div className="buy">
        <p className="price">{price}</p>
        <WhatsappButton message={candleQuestion(name, size)}>Pedir no WhatsApp</WhatsappButton>
      </div>
    </article>
  );
}
