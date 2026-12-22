import { type Delivery, formatPrice, mostInstallments, type OrderForm, readyIn, workingDays } from "@romantize/core";
import { WhatsappButton } from "../../components/whatsapp-button";
import { orderProblem } from "./checkout";
import type { Shipping } from "./use-shipping";

interface DeliveryChoiceProps {
  disabled: boolean;
  pickup: boolean;
  /** Working days until it can be collected. */
  pickupDays: number;
  onChoose: (delivery: Delivery) => void;
}

export function DeliveryChoice({ disabled, pickup, pickupDays, onChoose }: DeliveryChoiceProps) {
  return (
    <fieldset disabled={disabled}>
      <legend>Como receber</legend>
      <div className="shipping">
        <label className="shipping-option">
          <input type="radio" name="delivery" checked={!pickup} onChange={() => onChoose("carrier")} />
          <span>Receber em casa</span>
        </label>
        <label className="shipping-option">
          <input type="radio" name="delivery" checked={pickup} onChange={() => onChoose("pickup")} />
          <span>
            Retirar em Florianópolis
            <small>{readyIn(pickupDays)}, em lugar e horário combinados pelo WhatsApp</small>
          </span>
          <strong>Grátis</strong>
        </label>
      </div>
    </fieldset>
  );
}

interface ShippingChoiceProps {
  shipping: Shipping;
  chosen: string | undefined;
  onChoose: (id: string) => void;
  onRetry: () => void;
  /** What to ask on WhatsApp when nothing can be chosen. */
  question: string;
  /** The shipping was paid already, so its price says nothing. */
  isPaid?: boolean;
}

export function ShippingChoice({ shipping, chosen, onChoose, onRetry, question, isPaid = false }: ShippingChoiceProps) {
  return (
    <fieldset aria-busy={shipping.state === "loading"}>
      <legend>Entrega</legend>
      <div className="shipping" aria-live="polite">
        {shipping.state === "waiting" && (
          <p>{isPaid ? "Digite o CEP para ver o prazo." : "Digite o CEP para ver os preços e os prazos."}</p>
        )}
        {shipping.state === "loading" && <p>Buscando as formas de entrega…</p>}
        {shipping.state === "failed" && (
          <>
            <p>{orderProblem(shipping.code)}</p>
            <div className="checkout-help">
              <button type="button" className="text-link" onClick={onRetry}>
                Tentar de novo
              </button>
              <WhatsappButton className="text-link" message={question}>
                Pedir ajuda no WhatsApp
              </WhatsappButton>
            </div>
          </>
        )}
        {shipping.state === "ready" &&
          shipping.quote.options.map(({ id, name, days, priceCents }) => (
            <label key={id} className="shipping-option">
              <input type="radio" name="shipping" value={id} checked={id === chosen} onChange={() => onChoose(id)} />
              <span>
                {name}
                <small>até {workingDays(days)}</small>
              </span>
              <strong>{isPaid ? "Já pago" : priceCents === 0 ? "Grátis" : formatPrice(priceCents)}</strong>
            </label>
          ))}
      </div>
    </fieldset>
  );
}

interface PaymentChoiceProps {
  disabled: boolean;
  payment: OrderForm["payment"];
  onChoose: (payment: OrderForm["payment"]) => void;
}

export function PaymentChoice({ disabled, payment, onChoose }: PaymentChoiceProps) {
  return (
    <fieldset disabled={disabled}>
      <legend>Pagamento</legend>
      <div className="shipping">
        <label className="shipping-option">
          <input type="radio" name="payment" checked={payment === "pix"} onChange={() => onChoose("pix")} />
          <span>Pix</span>
        </label>
        <label className="shipping-option">
          <input type="radio" name="payment" checked={payment === "card"} onChange={() => onChoose("card")} />
          <span>
            Cartão
            <small>em até {mostInstallments} vezes. Os dados do cartão são pedidos no próximo passo</small>
          </span>
        </label>
      </div>
    </fieldset>
  );
}

export function BuyTerms() {
  return (
    <p className="checkout-terms">
      Ao comprar, você concorda com os <a href="/termos">Termos</a>. Veja como cuidamos dos seus dados em{" "}
      <a href="/privacidade">Privacidade</a>.
    </p>
  );
}
