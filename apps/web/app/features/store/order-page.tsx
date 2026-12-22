import { type Cards, formatPrice, keptCosts, type Order, type OrderStage, orderQuestion, paidWith, readyIn, refundTime, workingDays } from "@romantize/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { ApiError, api } from "../../components/api";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { EndOrder } from "./end-order";
import { CardPayment } from "./card-payment";
import { readKey } from "./order-key";
import { TestNotice } from "./test-notice";

const pause = 5000;

type View = { state: "loading" | "missing" | "offline" } | { state: "ready"; order: Order };

export function OrderPage({ site, number }: { site: SiteCatalog; number: string }) {
  const [view, setView] = useState<View>({ state: "loading" });
  const waiting =
    view.state === "ready" && (view.order.status === "awaiting_payment" || (view.order.refund?.state === "waiting" && view.order.payment !== "outside"));

  const read = useCallback(async () => {
    try {
      const order = await api.get<Order>(`/orders/${encodeURIComponent(number)}`, readKey());
      setView({ state: "ready", order });
    } catch (error) {
      const missing = error instanceof ApiError && error.status === 404;
      // One lost answer does not take the code off the screen.
      setView((current) => (missing ? { state: "missing" } : current.state === "ready" ? current : { state: "offline" }));
    }
  }, [number]);

  useEffect(() => {
    void read();
    // Another order's link opened in this same tab changes only what follows the `#`.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [read]);

  // Asks again while it waits, and as soon as the customer comes back from the bank's app.
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(async () => {
        if (!document.hidden) await read();
        if (!stopped) next();
      }, pause);
    };
    next();
    const back = () => !document.hidden && void read();
    document.addEventListener("visibilitychange", back);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [waiting, read]);

  const question = view.state === "ready" ? orderQuestion(view.order.number) : generalQuestion;
  return (
    <SitePage site={site} isPurchase>
      {view.state === "ready" ? (
        <OrderView
          order={view.order}
          store={site.store}
          onOrder={(order) => setView({ state: "ready", order })}
          onReload={read}
          question={question}
        />
      ) : view.state === "loading" ? (
        <Notice title="Abrindo o pedido">
          <p role="status">Só um instante.</p>
        </Notice>
      ) : view.state === "missing" ? (
        <Notice title="Pedido não encontrado">
          <p>Abra o link completo que você recebeu ao comprar. Sem a parte final, o pedido não aparece.</p>
          <WhatsappButton className="button" message={question}>
            Falar no WhatsApp
          </WhatsappButton>
        </Notice>
      ) : (
        <Notice title="O pedido não carregou">
          <p>Confira a internet e tente de novo.</p>
          <button type="button" className="button" onClick={read}>
            Tentar de novo
          </button>
        </Notice>
      )}
    </SitePage>
  );
}

const titles = {
  awaiting_payment: "Falta só o pagamento",
  expired: "O tempo para pagar acabou",
  canceled: "Pedido cancelado",
};

const stageTitles: Record<OrderStage, string> = {
  paid: "Pagamento confirmado",
  preparing: "Em preparo",
  sent: "Pedido enviado",
  undelivered: "A entrega não foi concluída",
  delivered: "Pedido entregue",
};

function titleOf({ status, stage, pickup, withdrawalAskedAt }: Order) {
  if (status !== "paid") return titles[status];
  if (withdrawalAskedAt) return "Em cancelamento";
  return pickup && stage === "delivered" ? "Pedido retirado" : stageTitles[stage ?? "paid"];
}

interface OrderViewProps {
  order: Order;
  store: SiteCatalog["store"];
  onOrder: (order: Order) => void;
  onReload: () => Promise<void>;
  question: string;
}

function OrderView({ order, question, store, ...paying }: OrderViewProps) {
  return (
    <div className="order">
      <header>
        <p>Pedido {order.number}</p>
        <h1 aria-live="polite">{isChecking(order) ? "Confirmando o pagamento" : titleOf(order)}</h1>
      </header>
      {order.test && <TestNotice />}
      <div className="order-parts">
        <section aria-label="Pagamento">
          {order.status === "awaiting_payment" && <Payment order={order} cards={store?.cards ?? null} {...paying} />}
          {order.status === "paid" && (
            <>
              {/* No preparation, sending or new delivery is promised to someone who asked to cancel. */}
              {!(order.withdrawalAskedAt && !isOnItsWay(order)) && <Progress order={order} />}
              <p>Você pagou com {paidWith(order)}.</p>
              {order.stage === "paid" && !order.withdrawalAskedAt && <EmailNote order={order} />}
            </>
          )}
          {order.status === "expired" && (
            <>
              <p>O pedido deixou de ficar reservado e nada foi cobrado. Se ainda quiser, é só comprar de novo.</p>
              <a className="button" href="/velas">
                Ver as velas
              </a>
            </>
          )}
          {order.status === "canceled" && <Refund order={order} />}
          <EndOrder order={order} store={store} {...paying} />
          {store?.accounts && (
            <a className="text-link" href="/conta">
              Todos os seus pedidos
            </a>
          )}
          <WhatsappButton className="text-link" message={question}>
            Ajuda no WhatsApp
          </WhatsappButton>
        </section>
        <section className="order-summary" aria-labelledby="summary">
          <h2 id="summary">Seu pedido</h2>
          <dl className="totals">
            {order.items.map(({ name, size, quantity, priceCents }) => (
              <div key={`${name} ${size}`}>
                <dt>
                  {quantity} × {name}, {size}
                </dt>
                <dd>{formatPrice(priceCents * quantity)}</dd>
              </div>
            ))}
            {order.discountCents > 0 && (
              <div>
                <dt>Desconto combinado</dt>
                <dd>− {formatPrice(order.discountCents)}</dd>
              </div>
            )}
            <div>
              <dt>{order.shipping.name}</dt>
              <dd>{order.pickup ? "Grátis" : formatPrice(order.shippingCents)}</dd>
            </div>
            <div className="total">
              <dt>Total</dt>
              <dd>{formatPrice(order.totalCents)}</dd>
            </div>
          </dl>
          <h2>{order.pickup ? "Retirada" : "Entrega"}</h2>
          {order.pickup ? (
            <p>Em Florianópolis. O lugar e o horário a gente combina pelo WhatsApp, depois do pagamento.</p>
          ) : (
            <address>
              {order.name}
              {order.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          )}
        </section>
      </div>
    </div>
  );
}

/** Where a paid order is, and what comes next. */
function Progress({ order }: { order: Order }) {
  const { stage, pickup, tracking, shipping } = order;
  const name = order.name.split(" ")[0];
  if (stage === "delivered") {
    return <p>{pickup ? "Você já retirou as suas velas." : "A entrega foi concluída."} Obrigado, {name}!</p>;
  }
  if (stage === "undelivered") {
    return <p>A transportadora não conseguiu entregar. Fale com a gente no WhatsApp para combinar a nova entrega.</p>;
  }
  if (stage === "sent") {
    return (
      <>
        <p>
          Suas velas estão a caminho, por {tracking?.carrier ?? shipping.name}.{" "}
          {tracking?.code ? (
            <>
              Código de rastreio: <strong className="tracking">{tracking.code}</strong>
            </>
          ) : (
            "O código de rastreio aparece aqui quando a transportadora informar."
          )}
        </p>
        {tracking?.url && (
          <a className="button" href={tracking.url} target="_blank" rel="noreferrer">
            Rastrear a entrega
          </a>
        )}
      </>
    );
  }
  return (
    <>
      <p>
        {stage === "preparing"
          ? `Estamos preparando as suas velas, ${name}.`
          : `Obrigado, ${name}! Recebemos o seu pagamento e vamos preparar o seu pedido.`}
      </p>
      {pickup ? (
        <p>
          Seu pedido fica {readyIn(shipping.days)}. Fale com a gente no WhatsApp para combinar o lugar e o horário da
          retirada.
        </p>
      ) : (
        <p>
          A entrega leva até {workingDays(shipping.days)}, por {shipping.name}.
        </p>
      )}
    </>
  );
}

function EmailNote({ order }: { order: Order }) {
  return order.test ? (
    <p>Durante os testes, os emails só chegam a quem é da equipe.</p>
  ) : (
    <p>Enviamos a confirmação para {order.email}.</p>
  );
}

function Refund({ order: { refund, payment } }: { order: Order }) {
  if (!refund) return <p>Nada foi cobrado.</p>;
  const amount = <strong>{formatPrice(refund.cents)}</strong>;
  if (payment === "outside") {
    return (
      <p role="status">
        {refund.state === "waiting" ? (
          <>Vamos devolver {amount}. Combinamos como com você pelo WhatsApp, e avisamos por email quando terminar.</>
        ) : (
          <>Dinheiro devolvido: {amount}, como combinamos.</>
        )}
      </p>
    );
  }
  const way = payment === "card" ? "no mesmo cartão" : "na conta que fez o Pix";
  const costs = keptCosts(refund.kept);
  const status = (
    <p role="status">
      {refund.state === "waiting" ? (
        <>
          Estamos devolvendo {amount} {way}. Esta página muda sozinha quando terminar, e avisamos por email.
        </>
      ) : (
        <>
          Dinheiro devolvido: {amount} {way}. {refundTime(payment)}
        </>
      )}
    </p>
  );
  if (costs.length === 0) return status;
  return (
    <>
      {status}
      <p>Descontamos do valor pago: {costs.map(([name, cents]) => `${name.toLowerCase()}, ${formatPrice(cents)}`).join("; ")}.</p>
    </>
  );
}

const isOnItsWay = ({ stage }: Order) => stage === "sent" || stage === "delivered";

const isChecking = (order: Order) => order.status === "awaiting_payment" && order.card?.state === "checking";

interface PaymentProps extends Omit<OrderViewProps, "question" | "store"> {
  /** How to ask for a card, or null when none is accepted. */
  cards: Cards | null;
}

/** The ways to pay an order that waits. A card that has no answer yet leaves none. */
function Payment({ order, cards, onOrder, onReload }: PaymentProps) {
  const [chosen, setChosen] = useState<"pix" | "card">();
  const way = cards ? (chosen ?? (order.pix || order.payment === "pix" ? "pix" : "card")) : "pix";
  if (isChecking(order)) {
    return (
      <p role="status">
        O pagamento com o cartão está sendo conferido. Costuma levar segundos, e às vezes mais. Você pode fechar esta
        página: o pedido fica reservado, e avisamos por email.
      </p>
    );
  }
  return (
    <>
      {cards && (
        <div className="ways" role="group" aria-label="Forma de pagamento">
          <button type="button" aria-pressed={way === "pix"} onClick={() => setChosen("pix")}>
            Pix
          </button>
          <button type="button" aria-pressed={way === "card"} onClick={() => setChosen("card")}>
            Cartão
          </button>
        </div>
      )}
      {way === "card" && cards ? (
        <CardPayment order={order} cards={cards} onOrder={onOrder} onReload={onReload} />
      ) : order.pix ? (
        <PixPayment pix={order.pix} cents={order.totalCents} />
      ) : (
        <NoPix order={order} onOrder={onOrder} />
      )}
    </>
  );
}

function PixPayment({ pix, cents }: { pix: NonNullable<Order["pix"]>; cents: number }) {
  const [copied, setCopied] = useState<"yes" | "no">();
  const image = `data:image/svg+xml,${encodeURIComponent(renderSVG(pix.code, { border: 2 }))}`;
  const until = new Date(Date.now() + pix.secondsLeft * 1000);

  async function copy() {
    try {
      await navigator.clipboard.writeText(pix.code);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <>
      <p>
        Pague <strong>{formatPrice(cents)}</strong> até as{" "}
        {until.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. O pedido fica reservado para você até lá.
      </p>
      <img className="pix-image" src={image} alt="QR code do Pix" width="220" height="220" />
      <p>Abra o aplicativo do seu banco, escolha pagar com Pix e aponte a câmera, ou use o código:</p>
      <code className="pix-code">{pix.code}</code>
      <button type="button" className="button" onClick={copy}>
        Copiar o código
      </button>
      <p role="status" className="pix-status">
        {copied === "yes" && "Código copiado. "}
        {copied === "no" && "O navegador não deixou copiar. Selecione o código acima. "}
        Esta página muda sozinha quando o pagamento chegar.
      </p>
    </>
  );
}

function NoPix({ order, onOrder }: Pick<OrderViewProps, "order" | "onOrder">) {
  const [state, setState] = useState<"idle" | "asking" | "failed">("idle");

  async function ask() {
    setState("asking");
    try {
      onOrder(await api.post<Order>(`/orders/${order.number}/payment`, {}, readKey()));
    } catch {
      setState("failed");
    }
  }

  // Choosing the Pix is asking for it. One that failed before waits for the button.
  const isFirst = useRef(order.payment !== "pix");
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when it opens
  useEffect(() => {
    if (isFirst.current) void ask();
    isFirst.current = false;
  }, []);

  return (
    <>
      <p>
        {state === "asking"
          ? "Gerando o código do Pix…"
          : "Seu pedido está guardado, mas o código do Pix não foi gerado. Nada foi cobrado."}
      </p>
      <button type="button" className="button" onClick={ask} disabled={state === "asking"}>
        {state === "asking" ? "Gerando…" : "Gerar o Pix de novo"}
      </button>
      <p role="status">{state === "failed" && "Ainda não deu certo. Tente em alguns minutos ou fale com a gente."}</p>
    </>
  );
}
