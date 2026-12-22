import { formatPrice, workingDays } from "@romantize/core";
import { useRef, useState } from "react";
import { bagQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { CandlePhoto } from "../site/candle-photo";
import { candlePath } from "../site/collections";
import { type BagLine, buyable, removeFromBag, setQuantity, totalOf } from "./bag";
import { orderProblem, wholeCep } from "./checkout";
import { Field } from "./field";
import { changeBag } from "./use-bag";
import { useShipping } from "./use-shipping";

/** The bag, for its own page and for the side of a candle's. */
export function BagContents({ lines, pickup }: { lines: BagLine[]; pickup: boolean }) {
  const top = useRef<HTMLDivElement>(null);
  const bought = buyable(lines);

  function remove(line: BagLine) {
    changeBag((bag) => removeFromBag(bag, [line.id]));
    // The button that was pressed is gone.
    top.current?.focus();
  }

  return (
    <div ref={top} className="bag" tabIndex={-1}>
      {lines.length === 0 ? (
        <div className="bag-empty">
          <p>Sua sacola está vazia.</p>
          <a className="button" href="/velas">
            Ver as velas
          </a>
        </div>
      ) : (
        <>
          <ul className="bag-lines">
            {lines.map((line) => (
              <BagItemLine key={line.id} line={line} onRemove={() => remove(line)} />
            ))}
          </ul>
          <div className="bag-summary">
            {bought.length > 0 ? (
              <>
                <BagShipping lines={lines} />
                {pickup && <p>Ou retire em Florianópolis, sem frete.</p>}
                <p className="bag-total" aria-live="polite">
                  Total sem o frete <strong>{formatPrice(totalOf(lines))}</strong>
                </p>
                <a className="button" href="/checkout">
                  Finalizar compra
                </a>
              </>
            ) : (
              <>
                <p>Nada na sacola pode ser comprado agora.</p>
                <a className="button" href="/velas">
                  Ver outras velas
                </a>
              </>
            )}
            <WhatsappButton className="text-link" message={bagQuestion(bought)}>
              Ajuda no WhatsApp
            </WhatsappButton>
          </div>
        </>
      )}
    </div>
  );
}

const notes = { sold_out: "Esgotada neste tamanho", gone: "Não está mais à venda pelo site" };

/** What the visitor should know about a line before buying. */
export function LineNote({ line }: { line: BagLine }) {
  if (line.state === "ready") return null;
  const note = line.state === "fewer" ? `Só ${line.quantity === 1 ? "resta 1" : `restam ${line.quantity}`} agora` : notes[line.state];
  return <span className="line-note">{note}</span>;
}

function BagItemLine({ line, onRemove }: { line: BagLine; onRemove: () => void }) {
  const { candle, size } = line;
  const name = candle && size ? `${candle.name}, ${size.label}` : "Vela que saiu do site";
  return (
    <li className={line.state === "ready" || line.state === "fewer" ? undefined : "is-out"}>
      {size ? <CandlePhoto photo={size.photo} eager /> : <span className="frame" />}
      <div>
        {candle && size ? (
          <p className="line-name">
            <a href={candlePath(candle)}>{candle.name}</a> {size.label}
          </p>
        ) : (
          <p className="line-name">{name}</p>
        )}
        <LineNote line={line} />
        <div className="line-actions">
          {"quantity" in line && <Quantity name={name} line={line} />}
          <button type="button" className="line-remove" aria-label={`Remover ${name}`} onClick={onRemove}>
            Remover
          </button>
        </div>
      </div>
      {"quantity" in line && <strong>{formatPrice(line.size.priceCents * line.quantity)}</strong>}
    </li>
  );
}

function Quantity({ name, line }: { name: string; line: Extract<BagLine, { quantity: number }> }) {
  const { id, quantity, size } = line;
  const change = (to: number) => to >= 1 && to <= size.available && changeBag((bag) => setQuantity(bag, id, to));
  // A button at its limit stays reachable, so that the keyboard does not lose its place.
  return (
    <div className="quantity" role="group" aria-label={`Quantidade de ${name}`}>
      <button type="button" aria-label="Menos uma" aria-disabled={quantity <= 1} onClick={() => change(quantity - 1)}>
        −
      </button>
      <span aria-live="polite">{quantity}</span>
      <button
        type="button"
        aria-label="Mais uma"
        aria-disabled={quantity >= size.available}
        onClick={() => change(quantity + 1)}
      >
        +
      </button>
    </div>
  );
}

function BagShipping({ lines }: { lines: BagLine[] }) {
  const [text, setText] = useState("");
  const items = buyable(lines).map(({ id, quantity }) => ({ sizeId: id, quantity }));
  const { shipping, askAgain } = useShipping(items, totalOf(lines), wholeCep(text));
  return (
    <div className="bag-shipping">
      <Field
        label="CEP, para saber o frete"
        name="cep"
        inputMode="numeric"
        autoComplete="postal-code"
        value={text}
        onValue={setText}
      />
      <div aria-live="polite">
        {shipping.state === "loading" && <p>Buscando as formas de entrega…</p>}
        {shipping.state === "failed" && (
          <>
            <p>{orderProblem(shipping.code)}</p>
            <button type="button" className="text-link" onClick={askAgain}>
              Tentar de novo
            </button>
          </>
        )}
        {shipping.state === "ready" && (
          <ul>
            {shipping.quote.options.map(({ id, name, days, priceCents }) => (
              <li key={id}>
                <span>
                  {name}, até {workingDays(days)}
                </span>
                <strong>{formatPrice(priceCents)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
