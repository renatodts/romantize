import { formatPrice, type Order, readyIn, workingDays } from "@romantize/core";
import { useCallback, useEffect, useState } from "react";
import { renderSVG } from "uqr";
import { ApiError, api } from "../../components/api";
import { generalQuestion, orderQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { TestNotice } from "./test-notice";

const pause = 5000;

type View = { state: "loading" | "missing" | "offline" } | { state: "ready"; order: Order };

/** The order's key is after the `#`, a part of the address that browsers never send to a server. */
const readKey = () => ({ "x-order-key": window.location.hash.slice(1) });

export function OrderPage({ site, number }: { site: SiteCatalog; number: string }) {
  const [view, setView] = useState<View>({ state: "loading" });
  const waiting = view.state === "ready" && view.order.status === "awaiting_payment";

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
        <OrderView order={view.order} onOrder={(order) => setView({ state: "ready", order })} question={question} />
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
  awaiting_payment: "Falta só o Pix",
  paid: "Pagamento confirmado",
  expired: "O tempo para pagar acabou",
};

interface OrderViewProps {
  order: Order;
  onOrder: (order: Order) => void;
  question: string;
}

function OrderView({ order, onOrder, question }: OrderViewProps) {
  return (
    <div className="order">
      <header>
        <p>Pedido {order.number}</p>
        <h1 aria-live="polite">{titles[order.status]}</h1>
      </header>
      {order.test && <TestNotice />}
      <div className="order-parts">
        <section aria-label="Pagamento">
          {order.status === "awaiting_payment" &&
            (order.pix ? <PixPayment pix={order.pix} cents={order.totalCents} /> : <NoPix order={order} onOrder={onOrder} />)}
          {order.status === "paid" && (
            <>
              <p>Obrigado, {order.name.split(" ")[0]}! Recebemos o seu pagamento e vamos preparar o seu pedido.</p>
              {order.pickup ? (
                <p>
                  Seu pedido fica {readyIn(order.shipping.days)}. Fale com a gente no WhatsApp para combinar o lugar e o
                  horário da retirada.
                </p>
              ) : (
                <p>
                  A entrega leva até {workingDays(order.shipping.days)}, por {order.shipping.name}.
                </p>
              )}
              <EmailNote order={order} />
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

function EmailNote({ order }: { order: Order }) {
  return order.test ? (
    <p>Durante os testes, os emails só chegam a quem é da equipe.</p>
  ) : (
    <p>Enviamos a confirmação para {order.email}.</p>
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

function NoPix({ order, onOrder }: Omit<OrderViewProps, "question">) {
  const [state, setState] = useState<"idle" | "asking" | "failed">("idle");

  async function ask() {
    setState("asking");
    try {
      onOrder(await api.post<Order>(`/orders/${order.number}/payment`, {}, readKey()));
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <p>Seu pedido está guardado, mas o código do Pix não foi gerado. Nada foi cobrado.</p>
      <button type="button" className="button" onClick={ask} disabled={state === "asking"}>
        {state === "asking" ? "Gerando…" : "Gerar o Pix de novo"}
      </button>
      <p role="status">{state === "failed" && "Ainda não deu certo. Tente em alguns minutos ou fale com a gente."}</p>
    </>
  );
}
