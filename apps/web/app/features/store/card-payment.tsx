import { type CardForm, type Cards, formatPrice, type Order, simulatedCards } from "@romantize/core";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { api } from "../../components/api";
import { cardProblem, installmentChoices, sendingProblem } from "./card";
import { openCardForm } from "./mercado-pago";
import { readKey } from "./order-key";
import { codeOf } from "./use-shipping";

/** Mercado Pago's own test payer, as in every payment of the test store. */
const testPayer = "test_payer@example.com";

interface CardPaymentProps {
  order: Order;
  cards: Cards;
  onOrder: (order: Order) => void;
  onReload: () => Promise<void>;
}

/** Pays an order by card. The number is typed in Mercado Pago's form, or nowhere when it is simulated. */
export function CardPayment({ order, cards, onOrder, onReload }: CardPaymentProps) {
  const [failure, setFailure] = useState<string>();
  /** A token is used once, so each try opens a new form. */
  const [tries, setTries] = useState(0);
  const refused = order.card?.state === "refused" ? cardProblem(order.card.problem ?? "") : undefined;

  async function send(card: CardForm) {
    setFailure(undefined);
    try {
      onOrder(await api.post<Order>(`/orders/${order.number}/card`, card, readKey()));
    } catch (error) {
      setFailure(sendingProblem(codeOf(error)));
      // It may have been charged, or the order may be over.
      await onReload();
    }
    setTries((count) => count + 1);
  }

  return (
    <>
      <p>
        Total de <strong>{formatPrice(order.totalCents)}</strong>, de uma vez ou parcelado.
      </p>
      {(failure ?? refused) && (
        <p className="checkout-failure" role="alert">
          {failure ?? refused}
        </p>
      )}
      {cards.publicKey === null ? (
        <SimulatedCard key={tries} cents={order.totalCents} onCard={send} />
      ) : (
        <MercadoPagoCard
          key={tries}
          publicKey={cards.publicKey}
          cents={order.totalCents}
          email={order.test ? testPayer : order.email}
          onCard={send}
        />
      )}
    </>
  );
}

const outcomes: Record<(typeof simulatedCards)[number], string> = {
  "simulated-approved": "Aprovado",
  "simulated-refused": "Recusado, sem limite",
  "simulated-review": "Em análise, e aprovado em um minuto",
};

/** Chooses how the payment ends. It has no field for a card, so that nobody types a real one here. */
function SimulatedCard({ cents, onCard }: { cents: number; onCard: (card: CardForm) => Promise<void> }) {
  const id = useId();
  const [outcome, setOutcome] = useState<keyof typeof outcomes>("simulated-approved");
  const [installments, setInstallments] = useState(1);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    await onCard({ token: outcome, method: "simulated", type: "credit_card", installments });
  }

  return (
    <form className="simulated-card" onSubmit={submit}>
      <fieldset>
        <legend>Cartão de teste: como ele responde</legend>
        {simulatedCards.map((option) => (
          <label key={option} className="shipping-option">
            <input type="radio" name="outcome" checked={outcome === option} onChange={() => setOutcome(option)} />
            <span>{outcomes[option]}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor={id}>Parcelas</label>
        <select id={id} value={installments} onChange={(event) => setInstallments(Number(event.target.value))}>
          {installmentChoices(cents).map(({ times, text }) => (
            <option key={times} value={times}>
              {text}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="button" disabled={sending}>
        {sending ? "Pagando…" : "Pagar"}
      </button>
    </form>
  );
}

interface MercadoPagoCardProps {
  publicKey: string;
  cents: number;
  email: string;
  onCard: (card: CardForm) => Promise<void>;
}

function MercadoPagoCard({ publicKey, cents, email, onCard }: MercadoPagoCardProps) {
  const container = useId().replace(/\W/g, "");
  const [state, setState] = useState<"opening" | "ready" | "broken">("opening");
  // The page reads the order again every few seconds, and the form must not start over with it.
  const send = useRef(onCard);
  send.current = onCard;
  useEffect(
    () =>
      openCardForm({
        publicKey,
        container,
        cents,
        email,
        onReady: () => setState("ready"),
        onCard: (card) => send.current(card),
        onBroken: () => setState("broken"),
      }),
    [publicKey, container, cents, email],
  );
  return (
    <>
      {state === "opening" && <p role="status">Abrindo o formulário do Mercado Pago…</p>}
      {state === "broken" && (
        <p role="alert">O formulário do cartão não abriu. Pague com Pix, ou recarregue a página para tentar de novo.</p>
      )}
      <div id={container} className="card-form" hidden={state === "broken"} />
    </>
  );
}
