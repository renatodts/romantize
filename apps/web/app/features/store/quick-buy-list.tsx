import { type CatalogProduct, formatPrice } from "@romantize/core";
import { useEffect, useState } from "react";
import { CandlePhoto } from "../site/candle-photo";
import { candlePath } from "../site/collections";
import { addToBag, type BagLine, candles as countCandles, unitsOf } from "./bag";
import { sizeToBuy } from "./quick-buy";
import { changeBag } from "./use-bag";

/** Candles to put in the bag without opening the page of each one. */
export function QuickBuyList({ candles, lines }: { candles: CatalogProduct[]; lines: BagLine[] }) {
  const units = unitsOf(lines);
  return (
    <div className="quick-buy">
      <ul>
        {candles.map((candle) => (
          <QuickBuyCandle key={candle.slug} candle={candle} />
        ))}
      </ul>
      <p aria-live="polite">{units === 0 ? "Sua sacola está vazia." : `${countCandles(units)} na sacola.`}</p>
      {units > 0 && (
        <a className="button" href="/sacola">
          Abrir a sacola
        </a>
      )}
    </div>
  );
}

function QuickBuyCandle({ candle }: { candle: CatalogProduct }) {
  const [chosen, setChosen] = useState<string>();
  const [added, setAdded] = useState<string>();
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(undefined), 2000);
    return () => clearTimeout(timer);
  }, [added]);
  const size = sizeToBuy(candle, chosen);
  if (!size) return null;

  function pick(id: string) {
    setChosen(id);
    setAdded(undefined);
  }

  return (
    <li>
      <CandlePhoto photo={size.photo} />
      <div>
        <h3>
          <a href={candlePath(candle)}>{candle.name}</a>
        </h3>
        {candle.scent && <p className="quick-scent">{candle.scent}</p>}
        <div className="sizes" role="group" aria-label={`Tamanho de ${candle.name}`}>
          {candle.sizes.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={id === size.id} onClick={() => pick(id)}>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <p className="quick-price" aria-live="polite">
          {formatPrice(size.priceCents)}
        </p>
        {size.sale === "open" ? (
          <button
            type="button"
            className="button button-line"
            onClick={() => setAdded(changeBag((bag) => addToBag(bag, size)) ? "Adicionado" : "Já está no limite")}
          >
            {added ?? "Adicionar"}
            <span className="only-read">
              {candle.name}, {size.label}
            </span>
          </button>
        ) : (
          <p className="sold-out">Esgotada neste tamanho</p>
        )}
      </div>
    </li>
  );
}
