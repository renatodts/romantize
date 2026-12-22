import { formatDay, type Order } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { api } from "../../components/api";
import type { SiteCatalog } from "../site/catalog-reader";
import { GiveUpContact } from "../site/give-up-contact";
import { readKey } from "./order-key";
import { codeOf } from "./use-shipping";

interface EndOrderProps {
  order: Order;
  store: SiteCatalog["store"];
  onOrder: (order: Order) => void;
  onReload: () => Promise<void>;
}

const problems: Record<string, string> = {
  card_checking: "O pagamento com o cartão ainda está sendo conferido. Espere a resposta para cancelar.",
  not_cancelable: "O pedido mudou antes disso e não foi cancelado. Veja como ele está agora.",
};

/** How the customer ends an order: here while it is not paid, after one question, and by talking to the store afterwards. */
export function EndOrder({ order, store, onOrder, onReload }: EndOrderProps) {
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

  async function end() {
    setState("sending");
    setFailure(undefined);
    try {
      onOrder(await api.post<Order>(`/orders/${order.number}/cancel`, {}, readKey()));
    } catch (error) {
      setFailure(problems[codeOf(error)] ?? "Não deu certo agora. Tente de novo em instantes.");
      await onReload();
    }
    setState("idle");
  }

  if (!order.canCancel && !paid && !failure) return null;
  return (
    <div className="cancel">
      {failure && (
        <p className="checkout-failure" role="alert">
          {failure}
        </p>
      )}
      {paid && <GiveUp order={order} store={store} />}
      {order.canCancel &&
        (state === "idle" ? (
          <button ref={start} type="button" className="text-link" onClick={() => setState("asking")}>
            Cancelar pedido
          </button>
        ) : (
          <div ref={question} className="cancel-question" role="group" aria-labelledby="cancel" tabIndex={-1}>
            <p id="cancel">
              <strong>Cancelar o pedido {order.number}?</strong> Nada foi cobrado, e as velas deixam de ficar reservadas.
            </p>
            <div className="cancel-buttons">
              <button type="button" className="button" onClick={end} disabled={state === "sending"}>
                {state === "sending" ? "Cancelando…" : "Sim, cancelar"}
              </button>
              <button type="button" className="button button-line" onClick={keep} disabled={state === "sending"}>
                Não, manter
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

/** Only the team ends a paid order, so this tells how to ask, and until when. */
function GiveUp({ order, store }: Pick<EndOrderProps, "order" | "store">) {
  if (order.withdrawalAskedAt) {
    return <p role="status">Recebemos a sua desistência desta compra. Falamos com você para combinar os próximos passos.</p>;
  }
  if (!order.canWithdraw) {
    return <p>O prazo de 7 dias para desistir da compra terminou. Se precisar, fale com a gente no WhatsApp.</p>;
  }
  return (
    <p>
      Mudou de ideia? Para desistir da compra, <GiveUpContact store={store} order={order.number} />.{" "}
      {order.withdrawUntil
        ? `Você pode desistir até ${formatDay(order.withdrawUntil)}.`
        : "Você pode desistir até 7 dias depois de receber."}
    </p>
  );
}
