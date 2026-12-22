import { formatDay, type Order } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../components/api";
import { readKey } from "./order-key";
import { codeOf } from "./use-shipping";

interface EndOrderProps {
  order: Order;
  onOrder: (order: Order) => void;
  onReload: () => Promise<void>;
}

const problems: Record<string, string> = {
  card_checking: "O pagamento com o cartão ainda está sendo conferido. Espere a resposta para cancelar.",
  not_cancelable: "O pedido mudou, e não pode mais ser cancelado sozinho por aqui. Veja abaixo o que dá para fazer.",
  not_withdrawable: "O pedido mudou, e não dá mais para desistir por aqui. Fale com a gente no WhatsApp.",
};

/** What each way out says. `cancel` ends the order at once, and `withdraw` tells the store, which returns the money. */
function wordsOf({ status, canCancel, pickup, stage, number }: Order) {
  if (!canCancel) {
    return {
      path: "withdraw",
      start: "Desistir da compra",
      question: `Desistir da compra do pedido ${number}?`,
      text:
        pickup || stage === "preparing"
          ? "Avisamos a loja agora, e devolvemos todo o valor, pelo mesmo meio do pagamento."
          : "Avisamos a loja agora. Falamos com você no WhatsApp para combinar a volta das velas, e devolvemos todo o valor.",
      yes: "Sim, desistir",
      sending: "Enviando…",
    };
  }
  return status === "paid"
    ? {
        path: "cancel",
        start: "Cancelar e receber o dinheiro de volta",
        question: `Cancelar o pedido ${number}?`,
        text: "Devolvemos todo o valor, pelo mesmo meio do pagamento.",
        yes: "Sim, cancelar",
        sending: "Cancelando…",
      }
    : {
        path: "cancel",
        start: "Cancelar pedido",
        question: `Cancelar o pedido ${number}?`,
        text: "Nada foi cobrado, e as velas deixam de ficar reservadas.",
        yes: "Sim, cancelar",
        sending: "Cancelando…",
      };
}

/** How the customer ends an order: at once, or by giving up the purchase. It asks once before either. */
export function EndOrder({ order, onOrder, onReload }: EndOrderProps) {
  const [state, setState] = useState<"idle" | "asking" | "sending">("idle");
  const [failure, setFailure] = useState<string>();
  const question = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const paid = order.status === "paid";
  const words = wordsOf(order);
  // The page may change by itself while it asks, and nobody agrees to what was not asked.
  const asked = useRef(words.path);

  useEffect(() => {
    if (state === "asking") question.current?.focus();
  }, [state]);

  function keep() {
    setState("idle");
    requestAnimationFrame(() => start.current?.focus());
  }

  async function end() {
    if (asked.current !== words.path) return keep();
    setState("sending");
    setFailure(undefined);
    try {
      const after = await api.post<Order>(`/orders/${order.number}/${words.path}`, { paid }, readKey());
      // It was paid at the same moment, so what the customer agreed to is no longer what would happen.
      if (after.status === "paid" && !paid) setFailure("O pagamento acabou de chegar, então o pedido não foi cancelado.");
      onOrder(after);
    } catch (error) {
      setFailure(problems[codeOf(error)] ?? "Não deu certo agora. Tente de novo em instantes.");
      await onReload();
    }
    setState("idle");
  }

  const canEnd = order.canCancel || order.canWithdraw;
  if (!canEnd && !paid && !failure) return null;
  return (
    <div className="cancel">
      {failure && (
        <p className="checkout-failure" role="alert">
          {failure}
        </p>
      )}
      {order.withdrawalAskedAt ? (
        <p role="status">
          Você desistiu desta compra, e a loja já foi avisada. Vamos falar com você no WhatsApp e devolver todo o valor.
          Enviamos a confirmação por email.
        </p>
      ) : !canEnd ? (
        paid && <p>O prazo de 7 dias para desistir da compra terminou. Se precisar, fale com a gente no WhatsApp.</p>
      ) : state === "idle" ? (
        <>
          <button
            ref={start}
            type="button"
            className="text-link"
            onClick={() => {
              asked.current = words.path;
              setState("asking");
            }}
          >
            {words.start}
          </button>
          {order.canWithdraw && order.withdrawUntil && <p>Você pode desistir até {formatDay(order.withdrawUntil)}.</p>}
        </>
      ) : (
        <div ref={question} className="cancel-question" role="group" aria-labelledby="cancel" tabIndex={-1}>
          <p id="cancel">
            <strong>{words.question}</strong> {words.text}
          </p>
          <div className="cancel-buttons">
            <button type="button" className="button" onClick={end} disabled={state === "sending"}>
              {state === "sending" ? words.sending : words.yes}
            </button>
            <button type="button" className="button button-line" onClick={keep} disabled={state === "sending"}>
              Não, manter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
