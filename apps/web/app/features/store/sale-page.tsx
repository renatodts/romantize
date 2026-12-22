import {
  type AgreedSale,
  type CustomerField,
  type Delivery,
  type FieldProblem,
  formatPrice,
  type OrderAccess,
  type OrderForm,
  type SaleProblem,
  type ShippingQuote,
} from "@romantize/core";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../components/api";
import { generalQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { CandlePhoto } from "../site/candle-photo";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { AddressFields } from "./address-fields";
import { candles } from "./bag";
import { createRequestKeys, emptyForm, type OrderContent, orderProblem, problemText, tidy, tidyForm, wholeCep, withoutAddress } from "./checkout";
import { BuyTerms, DeliveryChoice, PaymentChoice, ShippingChoice } from "./checkout-parts";
import { Field } from "./field";
import { saleAt } from "./sale-key";
import { TestNotice } from "./test-notice";
import { useCep } from "./use-cep";
import { codeOf, useShipping } from "./use-shipping";

type View = { state: "loading" | "missing" | "offline" } | { state: "ready"; sale: AgreedSale };

/** What was agreed on WhatsApp, for the customer to complete and pay. The team can fill it in at the same link. */
export function SalePage({ site, id }: { site: SiteCatalog; id: string }) {
  const [view, setView] = useState<View>({ state: "loading" });

  const read = useCallback(async () => {
    const { path, headers } = saleAt(id);
    try {
      setView({ state: "ready", sale: await api.get<AgreedSale>(path, headers) });
    } catch (error) {
      setView({ state: error instanceof ApiError && error.status === 404 ? "missing" : "offline" });
    }
  }, [id]);

  useEffect(() => {
    void read();
    // Another sale's link opened in this same tab changes only what follows the `#`.
    window.addEventListener("hashchange", read);
    // Coming back from the order, the browser may show this page as it was left.
    const back = (event: PageTransitionEvent) => event.persisted && void read();
    window.addEventListener("pageshow", back);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("pageshow", back);
    };
  }, [read]);

  return (
    <SitePage site={site} isPurchase>
      {view.state === "ready" ? (
        <SaleView site={site} id={id} sale={view.sale} onReload={read} />
      ) : view.state === "loading" ? (
        <Notice title="Abrindo a sua compra">
          <p role="status">Só um instante.</p>
        </Notice>
      ) : view.state === "missing" ? (
        <Notice title="Compra não encontrada">
          <p>Abra o link completo que você recebeu no WhatsApp. Sem a parte final, a compra não aparece.</p>
          <Help />
        </Notice>
      ) : (
        <Notice title="A compra não carregou">
          <p>Confira a internet e tente de novo.</p>
          <button type="button" className="button" onClick={read}>
            Tentar de novo
          </button>
        </Notice>
      )}
    </SitePage>
  );
}

const Help = ({ className = "button" }: { className?: string }) => (
  <WhatsappButton className={className} message={generalQuestion}>
    Falar no WhatsApp
  </WhatsappButton>
);

const closed: Partial<Record<SaleProblem, { title: string; text: string }>> = {
  sold_out: { title: "Uma das velas acabou", text: "Fale com a gente para combinar outra ou esperar a próxima leva." },
  not_for_sale: { title: "Esta compra está parada por enquanto", text: "Fale com a gente para combinar como seguir." },
  link_expired: { title: "Este link venceu", text: "Ele vale por 30 dias. Fale com a gente para receber um novo." },
};

function SaleView({ site, id, sale, onReload }: { site: SiteCatalog; id: string; sale: AgreedSale; onReload: () => Promise<void> }) {
  const { state, order, problem } = sale;
  if (order) {
    return (
      <Notice title={state === "paying" ? "Falta só o pagamento" : "Esta compra já virou um pedido"}>
        <a className="button" href={`/pedidos/${order.number}#${order.key}`}>
          Abrir o pedido {order.number}
        </a>
        <Help className="text-link" />
      </Notice>
    );
  }
  if (state === "canceled") {
    return (
      <Notice title="Esta compra foi cancelada">
        <p>Se ainda quiser as velas, fale com a gente.</p>
        <Help />
      </Notice>
    );
  }
  const reason = problem && closed[problem];
  if (reason) {
    return (
      <Notice title={reason.title}>
        <p>{reason.text}</p>
        <Help />
      </Notice>
    );
  }
  return <SaleForm site={site} id={id} sale={sale} onReload={onReload} />;
}

function SaleForm({ site, id, sale, onReload }: Parameters<typeof SaleView>[0]) {
  const { items, itemsCents, discountCents, received, known } = sale;
  const [form, setForm] = useState(() => {
    const contact = { ...emptyForm, name: sale.name, email: sale.email, whatsapp: sale.whatsapp.replace(/^55/, "") };
    return { ...contact, whatsapp: tidy("whatsapp", contact.whatsapp) };
  });
  const [problems, setProblems] = useState<Partial<Record<CustomerField, FieldProblem>>>({});
  const [wanted, setWanted] = useState<Delivery>(known?.delivery ?? "carrier");
  const [wayToPay, setWayToPay] = useState<OrderForm["payment"]>("pix");
  const [shippingId, setShippingId] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  const formElement = useRef<HTMLFormElement>(null);
  const failureElement = useRef<HTMLParagraphElement>(null);
  const [keys] = useState(() => createRequestKeys(() => crypto.randomUUID()));
  const { cep, cepNote, markTyped, putAddress } = useCep(form, setForm, () =>
    setProblems(({ street, district, city, state, ...rest }) => rest),
  );

  const pickupDays = sale.pickup ? (site.store?.pickupDays ?? null) : null;
  const pickup = wanted === "pickup" && pickupDays !== null;
  const payment = site.store?.cards ? wayToPay : "pix";
  const wantedItems = items.map(({ sizeId, quantity }) => ({ sizeId, quantity }));
  const { shipping, askAgain } = useShipping(wantedItems, itemsCents, pickup ? null : cep, ({ cep: to }) => {
    const { path, headers } = saleAt(id);
    return api.post<ShippingQuote>(`${path}/quotes`, { cep: to }, headers);
  });
  const options = shipping.state === "ready" ? shipping.quote.options : [];
  // What was agreed leaves one way, and there is nothing to choose.
  const only = options.length === 1 ? options[0] : undefined;
  const option = only ?? options.find((one) => one.id === shippingId);
  const shippingCents = pickup ? 0 : option?.priceCents;
  // What was paid is known before the address.
  const shownCents = received ? (sale.shippingCents ?? 0) : shippingCents;
  const units = items.reduce((sum, { quantity }) => sum + quantity, 0);

  // What the team already typed. After the form, so that its CEP does not write over the rest.
  const knownCep = known && wholeCep(known.cep);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what the page starts with
  useEffect(() => {
    if (known) putAddress({ ...known, cep: tidy("cep", known.cep) });
  }, [known]);

  // A price is of one CEP. The team chose the way for the one that it typed.
  useEffect(() => setShippingId(cep && cep === knownCep ? known?.shippingId : undefined), [cep, known, knownCep]);

  const field = (name: CustomerField) => ({
    name,
    value: form[name],
    problem: problemText(name, problems[name]),
    onValue(value: string) {
      markTyped(name);
      setForm((current) => ({ ...current, [name]: value }));
      setProblems(({ [name]: _, ...rest }) => rest);
      setFailure(undefined);
    },
    onBlur: () => setForm((current) => ({ ...current, [name]: tidy(name, current[name]) })),
  });

  function focusOn(selector: string) {
    requestAnimationFrame(() => {
      (formElement.current?.querySelector<HTMLInputElement>(selector) ?? failureElement.current)?.focus();
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (shippingCents === undefined) {
      if (!cep) setProblems((current) => ({ ...current, cep: form.cep.trim() ? "invalid" : "required" }));
      setFailure(cep ? "Escolha uma forma de entrega para continuar." : "Digite o CEP para ver as formas de entrega.");
      focusOn(cep ? '[name="shipping"]' : '[name="cep"]');
      return;
    }
    setSending(true);
    setFailure(undefined);
    setProblems({});
    const content: OrderContent = {
      ...tidyForm(pickup ? withoutAddress(form) : form),
      items: wantedItems,
      payment,
      delivery: pickup ? "pickup" : "carrier",
      shippingId: pickup ? "" : (option?.id ?? ""),
      expected: { itemsCents, discountCents, shippingCents },
    };
    try {
      const { number, key } = await makeOrder(content);
      window.location.assign(`/pedidos/${number}#${key}`);
      // The button stays off while the browser leaves the page.
      return;
    } catch (error) {
      if (error instanceof ApiError) setProblems(error.fields as typeof problems);
      const code = codeOf(error);
      setFailure(orderProblem(code));
      if (code === "no_shipping") await askAgain();
      focusOn('[aria-invalid="true"]');
      // The terms may be others now, or it may no longer be for sale.
      if (["price_changed", "sold_out", "not_for_sale", "sale_over"].includes(code)) await onReload();
      // The shipping is part of what was agreed, and the same CEP does not ask for it again.
      if (code === "price_changed") await askAgain();
    }
    setSending(false);
  }

  async function makeOrder(content: OrderContent) {
    const { path, headers } = saleAt(id);
    const send = () => api.post<OrderAccess>(`${path}/order`, { ...content, requestKey: keys.keyFor(content) }, headers);
    try {
      return await send();
    } catch (error) {
      if (codeOf(error) !== "request_reused") throw error;
      keys.forget();
      return send();
    }
  }

  const button = received ? "Confirmar o pedido" : payment === "card" ? "Pagar com cartão" : "Pagar com Pix";
  return (
    <div className="checkout">
      <h1>Sua compra</h1>
      {site.store?.test && <TestNotice />}
      <p>
        {received
          ? "O seu pagamento já foi recebido. Complete os dados para a gente enviar as suas velas."
          : "Confira o que combinamos no WhatsApp, complete os seus dados e pague."}
      </p>
      <form ref={formElement} onSubmit={submit} noValidate>
        <div className="checkout-form">
          <fieldset>
            <legend>{received ? "Dados de quem comprou" : "Seus dados"}</legend>
            <Field label="Nome completo" autoComplete="name" {...field("name")} />
            <Field label="Email" type="email" autoComplete="email" {...field("email")} />
            <Field label="WhatsApp" type="tel" autoComplete="tel-national" className="half" {...field("whatsapp")} />
            <Field
              label="CPF"
              inputMode="numeric"
              autoComplete="off"
              className="half"
              hint={known?.cpfHint ? `Já temos o ${known.cpfHint}. Preencha só se for outro.` : "Para a nota fiscal e a entrega."}
              placeholder={known?.cpfHint || undefined}
              {...field("cpf")}
            />
          </fieldset>
          {pickupDays !== null && (
            <DeliveryChoice
              disabled={false}
              pickup={pickup}
              pickupDays={pickupDays}
              onChoose={(delivery) => {
                setWanted(delivery);
                setFailure(undefined);
              }}
            />
          )}
          {!pickup && (
            <>
              <fieldset>
                <legend>Endereço de entrega</legend>
                <AddressFields field={field} cepNote={cepNote} />
              </fieldset>
              <ShippingChoice
                shipping={shipping}
                chosen={option?.id}
                onChoose={setShippingId}
                onRetry={askAgain}
                question={generalQuestion}
                isPaid={received}
              />
            </>
          )}
          {!received && site.store?.cards && <PaymentChoice disabled={false} payment={payment} onChoose={setWayToPay} />}
        </div>

        <section className="checkout-summary" aria-labelledby="summary">
          <h2 id="summary">Resumo</h2>
          <ul className="bought">
            {items.map(({ sizeId, name, size, quantity }) => {
              const photo = site.products.flatMap(({ sizes }) => sizes).find((one) => one.id === sizeId)?.photo;
              return (
                <li key={sizeId}>
                  {photo ? <CandlePhoto photo={photo} eager /> : <span className="frame" />}
                  <p>
                    <strong>{name}</strong>
                    {quantity} × {size}
                  </p>
                </li>
              );
            })}
          </ul>
          <dl className="totals" aria-live="polite">
            <dt>{candles(units)}</dt>
            <dd>{formatPrice(itemsCents)}</dd>
            {discountCents > 0 && (
              <>
                <dt>Desconto combinado</dt>
                <dd>− {formatPrice(discountCents)}</dd>
              </>
            )}
            <dt>{pickup ? "Retirada" : "Entrega"}</dt>
            <dd>{shownCents === undefined ? "a calcular" : shownCents === 0 ? "grátis" : formatPrice(shownCents)}</dd>
            <dt className="total">{received ? "Total já pago" : "Total"}</dt>
            <dd className="total">
              {shownCents === undefined ? "–" : formatPrice(itemsCents - discountCents + shownCents)}
            </dd>
          </dl>
          {failure && (
            <p ref={failureElement} className="checkout-failure" role="alert" tabIndex={-1}>
              {failure}
            </p>
          )}
          <button type="submit" className="button" disabled={sending}>
            {sending ? "Preparando o pedido…" : button}
          </button>
          <BuyTerms />
          <Help className="text-link" />
        </section>
      </form>
    </div>
  );
}
