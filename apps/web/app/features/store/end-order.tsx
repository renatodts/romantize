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
  not_withdrawable: "O pedido mudou, e não dá mais para pedir o cancelamento por aqui. Fale com a gente no WhatsApp.",
};

/** What each way out says. `cancel` ends an order that was not paid, and `withdraw` only tells the team. */
const ways = {
  cancel: {
    start: "Cancelar pedido",
    question: (number: number) => `Cancelar o pedido ${number}?`,
    text: "Nada foi cobrado, e as velas deixam de ficar reservadas.",
    yes: "Sim, cancelar",
    sending: "Cancelando…",
  },
  withdraw: {
    start: "Pedir o cancelamento",
    question: (number: number) => `Pedir o cancelamento do pedido ${number}?`,
    text: "Avisamos a nossa equipe agora, e o pedido fica em cancelamento. Falamos com você para combinar a devolução.",
    yes: "Sim, pedir",
    sending: "Enviando…",
  },
};

/** How the customer ends an order: at once while it is not paid, and by asking the team afterwards. */
export function EndOrder({ order, store, onOrder, onReload }: EndOrderProps) {
  const [failure, setFailure] = useState<string>();
  const paid = order.status === "paid";
  const way = order.canCancel ? "cancel" : order.canWithdraw ? "withdraw" : null;

  async function end() {
    setFailure(undefined);
    try {
      onOrder(await api.post<Order>(`/orders/${order.number}/${way}`, {}, readKey()));
      // The page gets shorter, and what changed is at its top.
      window.scrollTo(0, 0);
    } catch (error) {
      setFailure(problems[codeOf(error)] ?? "Não deu certo agora. Tente de novo em instantes.");
      await onReload();
    }
  }

  if (!way && !paid && !failure) return null;
  return (
    <div className="cancel">
      {failure && (
        <p className="checkout-failure" role="alert">
          {failure}
        </p>
      )}
      {paid && <GiveUp order={order} store={store} />}
      {/* The page may change by itself while it asks, and nobody agrees to what was not asked. */}
      {way && <Ask key={way} words={ways[way]} number={order.number} onYes={end} />}
    </div>
  );
}

interface AskProps {
  words: (typeof ways)[keyof typeof ways];
  number: number;
  onYes: () => Promise<void>;
}

/** A button that asks once before it does anything. */
function Ask({ words, number, onYes }: AskProps) {
  const [state, setState] = useState<"idle" | "asking" | "sending">("idle");
  const question = useRef<HTMLDivElement>(null);
  const start = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (state === "asking") question.current?.focus();
  }, [state]);

  function keep() {
    setState("idle");
    requestAnimationFrame(() => start.current?.focus());
  }

  async function send() {
    setState("sending");
    await onYes();
    setState("idle");
  }

  if (state === "idle") {
    return (
      <button ref={start} type="button" className="text-link" onClick={() => setState("asking")}>
        {words.start}
      </button>
    );
  }
  return (
    <div ref={question} className="cancel-question" role="group" aria-labelledby="cancel" tabIndex={-1}>
      <p id="cancel">
        <strong>{words.question(number)}</strong> {words.text}
      </p>
      <div className="cancel-buttons">
        <button type="button" className="button" onClick={send} disabled={state === "sending"}>
          {state === "sending" ? words.sending : words.yes}
        </button>
        <button type="button" className="button button-line" onClick={keep} disabled={state === "sending"}>
          Não, manter
        </button>
      </div>
    </div>
  );
}

/** Where a request to cancel a paid order is, or how to make one and until when. */
function GiveUp({ order, store }: Pick<EndOrderProps, "order" | "store">) {
  if (order.withdrawalAskedAt) {
    return (
      <p role="status">
        Recebemos o seu pedido de cancelamento, e a nossa equipe está cuidando dele. Falamos com você para combinar a
        devolução. Se quiser ficar com as velas, avise a gente no WhatsApp.
      </p>
    );
  }
  if (!order.canWithdraw) {
    return <p>O prazo de 7 dias para desistir da compra terminou. Se precisar, fale com a gente no WhatsApp.</p>;
  }
  return (
    <p>
      Mudou de ideia? Peça o cancelamento aqui,{" "}
      <GiveUpContact store={store} order={order.number} />.{" "}
      {order.withdrawUntil
        ? `Você pode desistir da compra até ${formatDay(order.withdrawUntil)}.`
        : "Você pode desistir da compra até 7 dias depois de receber."}
    </p>
  );
}
