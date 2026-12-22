import {
  type CatalogProduct,
  type CatalogSize,
  type CepAddress,
  type CustomerField,
  type FieldProblem,
  formatPrice,
  type OrderAccess,
  type ShippingQuote,
} from "@romantize/core";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../components/api";
import { purchaseQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { CandlePhoto } from "../site/candle-photo";
import type { SiteCatalog } from "../site/catalog-reader";
import { candlePath } from "../site/collections";
import { SitePage } from "../site/site-page";
import {
  clearAddress,
  createRequestKeys,
  emptyForm,
  fillAddress,
  type OrderContent,
  orderProblem,
  problemText,
  tidy,
  tidyForm,
  wholeCep,
} from "./checkout";
import { Field } from "./field";
import { TestNotice } from "./test-notice";

interface CheckoutPageProps {
  site: SiteCatalog;
  candle: CatalogProduct;
  size: CatalogSize;
}

type Shipping = { state: "waiting" | "loading" } | { state: "ready"; quote: ShippingQuote } | { state: "failed"; code: string };

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : "unknown");

export function CheckoutPage({ site, candle, size }: CheckoutPageProps) {
  const [form, setForm] = useState(emptyForm);
  const [problems, setProblems] = useState<Partial<Record<CustomerField, FieldProblem>>>({});
  const [cepNote, setCepNote] = useState<string>();
  const [shipping, setShipping] = useState<Shipping>({ state: "waiting" });
  const [shippingId, setShippingId] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);
  // What is typed before the page is ready would be lost, so the fields open only then.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const formElement = useRef<HTMLFormElement>(null);
  const failureElement = useRef<HTMLParagraphElement>(null);
  /** The address fields the customer typed since the CEP is this one. */
  const typed = useRef(new Set<string>());
  /** What the last CEP filled in, which does not hold for another one. */
  const filled = useRef<CepAddress | null>(null);
  const [keys] = useState(() => createRequestKeys(() => crypto.randomUUID()));

  const cep = wholeCep(form.cep);
  const quote = shipping.state === "ready" ? shipping.quote : null;
  const option = quote?.options.find(({ id }) => id === shippingId);
  const priceCents = quote?.priceCents ?? size.priceCents;
  const question = purchaseQuestion(candle.name, size.label);

  // A new CEP brings its address and its shipping. An answer about an older one is dropped.
  const latest = useRef<string | null>(null);
  async function readShipping(of: string) {
    setShipping({ state: "loading" });
    try {
      const answer = await api.post<ShippingQuote>("/shipping/quotes", { sizeId: size.id, cep: of });
      if (latest.current === of) setShipping({ state: "ready", quote: answer });
    } catch (error) {
      if (latest.current === of) setShipping({ state: "failed", code: codeOf(error) });
    }
  }
  async function readAddress(of: string) {
    try {
      const address = await api.get<CepAddress>(`/cep/${of}`);
      if (latest.current !== of) return;
      filled.current = address;
      setForm((current) => fillAddress(current, address, typed.current));
      setProblems(({ street, district, city, state, ...rest }) => rest);
    } catch (error) {
      if (latest.current !== of) return;
      setCepNote(
        codeOf(error) === "not_found"
          ? "Não achamos este CEP. Confira os números."
          : "Não conseguimos buscar o endereço. Preencha os campos abaixo.",
      );
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another CEP asks again
  useEffect(() => {
    if (cep === latest.current) return;
    latest.current = cep;
    typed.current.clear();
    const old = filled.current;
    filled.current = null;
    if (old) setForm((current) => clearAddress(current, old));
    setCepNote(undefined);
    setShippingId(undefined);
    if (!cep) return setShipping({ state: "waiting" });
    void readAddress(cep);
    void readShipping(cep);
  }, [cep]);

  const field = (name: CustomerField) => ({
    name,
    value: form[name],
    problem: problemText(name, problems[name]),
    onValue(value: string) {
      typed.current.add(name);
      setForm((current) => ({ ...current, [name]: value }));
      setProblems(({ [name]: _, ...rest }) => rest);
      setFailure(undefined);
    },
    onBlur: () => setForm((current) => ({ ...current, [name]: tidy(name, current[name]) })),
  });

  function fail(code: string) {
    setFailure(orderProblem(code));
    // The first field to correct, or else what went wrong. Both exist only after the page is drawn again.
    requestAnimationFrame(() => {
      const wrong = formElement.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
      (wrong ?? failureElement.current)?.focus();
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (!option) {
      if (!cep) setProblems((current) => ({ ...current, cep: form.cep.trim() ? "invalid" : "required" }));
      setFailure(cep ? "Escolha uma forma de entrega para continuar." : "Digite o CEP para ver as formas de entrega.");
      requestAnimationFrame(() =>
        formElement.current?.querySelector<HTMLInputElement>(cep ? '[name="shipping"]' : '[name="cep"]')?.focus(),
      );
      return;
    }
    setSending(true);
    setFailure(undefined);
    setProblems({});
    const content: OrderContent = {
      ...tidyForm(form),
      sizeId: size.id,
      shippingId: option.id,
      expected: { priceCents, shippingCents: option.priceCents },
    };
    try {
      const { number, key } = await makeOrder(content);
      window.location.assign(`/pedidos/${number}#${key}`);
      // The button stays off while the browser leaves the page.
      return;
    } catch (error) {
      if (error instanceof ApiError) setProblems(error.fields as typeof problems);
      const code = codeOf(error);
      if (["price_changed", "no_shipping", "sold_out"].includes(code) && cep) await readShipping(cep);
      fail(code);
    }
    setSending(false);
  }

  async function makeOrder(content: OrderContent) {
    const send = () => api.post<OrderAccess>("/orders", { ...content, requestKey: keys.keyFor(content) });
    try {
      return await send();
    } catch (error) {
      if (codeOf(error) !== "request_reused") throw error;
      keys.forget();
      return send();
    }
  }

  // Coming back from the order, the browser may show this page as it was left.
  useEffect(() => {
    const back = () => setSending(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  return (
    <SitePage site={site} isPurchase>
      <div className="checkout">
        <h1>Sua compra</h1>
        <TestNotice />
        <noscript>
          <p>Para comprar pelo site, ligue o JavaScript do navegador. Se preferir, peça pelo WhatsApp.</p>
        </noscript>
        <form ref={formElement} onSubmit={submit} noValidate>
          <div className="checkout-form">
            <fieldset disabled={!ready}>
              <legend>Seus dados</legend>
              <Field label="Nome completo" autoComplete="name" {...field("name")} />
              <Field label="Email" type="email" autoComplete="email" {...field("email")} />
              <Field label="WhatsApp" type="tel" autoComplete="tel-national" className="half" {...field("whatsapp")} />
              <Field
                label="CPF"
                inputMode="numeric"
                autoComplete="off"
                className="half"
                hint="Para a nota fiscal e a entrega."
                {...field("cpf")}
              />
            </fieldset>
            <fieldset disabled={!ready}>
              <legend>Endereço de entrega</legend>
              <Field
                label="CEP"
                inputMode="numeric"
                autoComplete="postal-code"
                className="half"
                hint={cepNote}
                {...field("cep")}
              />
              <Field label="Rua" autoComplete="address-line1" {...field("street")} />
              <Field label="Número" className="third" autoComplete="off" {...field("number")} />
              <Field
                label="Complemento (opcional)"
                className="two-thirds"
                autoComplete="address-line2"
                {...field("complement")}
              />
              <Field label="Bairro" autoComplete="address-level3" {...field("district")} />
              <Field label="Cidade" className="two-thirds" autoComplete="address-level2" {...field("city")} />
              <Field label="Estado" className="third" autoComplete="address-level1" maxLength={2} {...field("state")} />
            </fieldset>
            <fieldset aria-busy={shipping.state === "loading"}>
              <legend>Entrega</legend>
              <div className="shipping" aria-live="polite">
                {shipping.state === "waiting" && <p>Digite o CEP para ver os preços e os prazos.</p>}
                {shipping.state === "loading" && <p>Buscando as formas de entrega…</p>}
                {shipping.state === "failed" && (
                  <>
                    <p>
                      {shipping.code === "offline"
                        ? "Sem resposta. Confira a internet e tente de novo."
                        : orderProblem(shipping.code)}
                    </p>
                    <div className="checkout-help">
                      <button type="button" className="text-link" onClick={() => cep && void readShipping(cep)}>
                        Tentar de novo
                      </button>
                      <WhatsappButton className="text-link" message={question}>
                        Pedir ajuda no WhatsApp
                      </WhatsappButton>
                    </div>
                  </>
                )}
                {quote?.options.map(({ id, name, days, priceCents: cents }) => (
                  <label key={id} className="shipping-option">
                    <input
                      type="radio"
                      name="shipping"
                      value={id}
                      checked={id === shippingId}
                      onChange={() => setShippingId(id)}
                    />
                    <span>
                      {name}
                      <small>até {days === 1 ? "1 dia útil" : `${days} dias úteis`}</small>
                    </span>
                    <strong>{formatPrice(cents)}</strong>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <section className="checkout-summary" aria-labelledby="summary">
            <h2 id="summary">Resumo</h2>
            <div className="bought">
              <CandlePhoto photo={size.photo} eager />
              <p>
                <strong>{candle.name}</strong>
                {size.label}
                <a href={candlePath(candle)}>Voltar para a vela</a>
              </p>
            </div>
            <dl className="totals" aria-live="polite">
              <dt>1 vela</dt>
              <dd>{formatPrice(priceCents)}</dd>
              <dt>Entrega</dt>
              <dd>{option ? formatPrice(option.priceCents) : "a calcular"}</dd>
              <dt className="total">Total</dt>
              <dd className="total">{option ? formatPrice(priceCents + option.priceCents) : "–"}</dd>
            </dl>
            {failure && (
              <p ref={failureElement} className="checkout-failure" role="alert" tabIndex={-1}>
                {failure}
              </p>
            )}
            <button type="submit" className="button" disabled={sending || !ready}>
              {sending ? "Preparando o Pix…" : "Pagar com Pix"}
            </button>
            <p className="checkout-terms">
              Ao comprar, você concorda com os <a href="/termos">Termos</a>. Veja como cuidamos dos seus dados em{" "}
              <a href="/privacidade">Privacidade</a>.
            </p>
            <WhatsappButton className="text-link" message={question}>
              Ajuda no WhatsApp
            </WhatsappButton>
          </section>
        </form>
      </div>
    </SitePage>
  );
}
