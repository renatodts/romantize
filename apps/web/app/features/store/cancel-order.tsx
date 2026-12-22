import type { Order } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../components/api";
import { readKey } from "./order-key";
import { codeOf } from "./use-shipping";

interface CancelOrderProps {
  order: Order;
  onOrder: (order: Order) => void;
  onReload: () => Promise<void>;
}

const problems: Record<string, string> = {
  card_checking: "O pagamento com o cartão ainda está sendo conferido. Espere a resposta para cancelar.",
  not_cancelable: "Este pedido não pode mais ser cancelado por aqui. Fale com a gente no WhatsApp.",
};

/** Asks once before it cancels, and says what happens to the money. */
export function CancelOrder({ order, onOrder, onReload }: CancelOrderProps) {
  const [state, setState] = useState<"idle" | "asking" | "sending">("idle");
  const [failure, setFailure] = useState<string>();
  const question = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const paid = order.status === "paid";

  useEffect(() => {
    if (state === "asking") question.current?.focus();
  }, [state]);

  function keep() {
    setState("idle");
    requestAnimationFrame(() => start.current?.focus());
  }

  async function cancel() {
    setState("sending");
    setFailure(undefined);
    try {
      const after = await api.post<Order>(`/orders/${order.number}/cancel`, { paid }, readKey());
      // It was paid at the same moment, so what the customer agreed to is no longer what would happen.
      if (after.status === "paid" && !paid) setFailure("O pagamento acabou de chegar, então o pedido não foi cancelado.");
      onOrder(after);
    } catch (error) {
      setFailure(problems[codeOf(error)] ?? "Não conseguimos cancelar agora. Tente de novo em instantes.");
      await onReload();
    }
    setState("idle");
  }

  return (
    <div className="cancel">
      {failure && (
        <p className="checkout-failure" role="alert">
          {failure}
        </p>
      )}
      {state === "idle" ? (
        <button ref={start} type="button" className="text-link" onClick={() => setState("asking")}>
          {paid ? "Cancelar e receber o dinheiro de volta" : "Cancelar pedido"}
        </button>
      ) : (
        <div ref={question} className="cancel-question" role="group" aria-labelledby="cancel" tabIndex={-1}>
          <p id="cancel">
            <strong>Cancelar o pedido {order.number}?</strong>{" "}
            {paid
              ? "Devolvemos todo o valor, pelo mesmo meio do pagamento."
              : "Nada foi cobrado, e as velas deixam de ficar reservadas."}
          </p>
          <div className="cancel-buttons">
            <button type="button" className="button" onClick={cancel} disabled={state === "sending"}>
              {state === "sending" ? "Cancelando…" : "Sim, cancelar"}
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
