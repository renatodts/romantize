import {
  type Account,
  type CepAddress,
  type CustomerField,
  type Delivery,
  type FieldProblem,
  formatPrice,
  mostInstallments,
  type OrderAccess,
  type OrderForm,
  readyIn,
  workingDays,
} from "@romantize/core";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { ApiError, api } from "../../components/api";
import { bagQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { type AccountView, readAccount } from "../account/use-account";
import { signInToBuy } from "../account/words";
import { CandlePhoto } from "../site/candle-photo";
import type { SiteCatalog } from "../site/catalog-reader";
import { Notice } from "../site/notice";
import { SitePage } from "../site/site-page";
import { type BagLine, buyable, candles, removeFromBag, totalOf, unitsOf } from "./bag";
import { LineNote } from "./bag-contents";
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
  withAccount,
  withoutAccount,
  withoutAddress,
} from "./checkout";
import { Field } from "./field";
import { TestNotice } from "./test-notice";
import { changeBag, useBag } from "./use-bag";
import { codeOf, isStale, useShipping } from "./use-shipping";

export function CheckoutPage({ site }: { site: SiteCatalog }) {
  const [form, setForm] = useState(emptyForm);
  const [problems, setProblems] = useState<Partial<Record<CustomerField, FieldProblem>>>({});
  const [cepNote, setCepNote] = useState<string>();
  const [wanted, setWanted] = useState<Delivery>("carrier");
  const [wayToPay, setWayToPay] = useState<OrderForm["payment"]>("pix");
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

  /** Who is signed in, and whether this order goes to their account. Unread, the purchase needs no account. */
  const [person, setPerson] = useState<AccountView>({ state: "loading" });
  const [kept, setKept] = useState<Account | null>(null);
  const latestForm = useRef(form);
  latestForm.current = form;

  function keepIn(account: Account) {
    setKept(account);
    setForm((current) => withAccount(current, account));
    setProblems(({ email, ...rest }) => rest);
  }
  function leaveAccount(account: Account) {
    setKept(null);
    setForm((current) => withoutAccount(current, account));
  }
  const readPerson = async () => {
    const account = await readAccount().catch(() => undefined);
    setPerson(account ? { state: "in", account } : { state: account === null ? "out" : "offline" });
    return account ?? null;
  };
  const accounts = site.store?.accounts ?? false;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens
  useEffect(() => {
    if (!accounts) return;
    void readPerson().then((account) => {
      const typedEmail = latestForm.current.email.trim().toLowerCase();
      // Someone who already typed another email is buying for themselves.
      if (account && (!typedEmail || typedEmail === account.email)) keepIn(account);
    });
  }, []);

  // Undefined while an older API runs beside this page, during an update.
  const pickupDays = site.store?.pickupDays ?? null;
  const pickup = wanted === "pickup" && pickupDays !== null;
  const payment = site.store?.cards ? wayToPay : "pix";
  const cep = wholeCep(form.cep);
  const bag = useBag(site);
  /** What was just ordered. It left the bag, and stays on the screen while the browser opens the order. */
  const [ordered, setOrdered] = useState<BagLine[] | null>(null);
  const lines = ordered ?? bag;
  const bought = buyable(lines ?? []);
  const items = bought.map(({ id, quantity }) => ({ sizeId: id, quantity }));
  const itemsCents = totalOf(bought);
  const { shipping, askAgain } = useShipping(items, itemsCents, pickup ? null : cep);
  const { revalidate } = useRevalidator();
  const quote = shipping.state === "ready" ? shipping.quote : null;
  const option = quote?.options.find(({ id }) => id === shippingId);
  const shippingCents = pickup ? 0 : option?.priceCents;
  const question = bagQuestion(bought);

  // A new CEP brings its address. An answer about an older one is dropped.
  const latest = useRef<string | null>(null);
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
    if (cep) void readAddress(cep);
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

  function choose(delivery: Delivery) {
    setWanted(delivery);
    setFailure(undefined);
  }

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
    if (sending || bought.length === 0) return;
    if (shippingCents === undefined) {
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
      ...tidyForm(pickup ? withoutAddress(form) : form),
      items,
      payment,
      delivery: pickup ? "pickup" : "carrier",
      shippingId: pickup ? "" : (option?.id ?? ""),
      expected: { itemsCents, shippingCents },
      account: kept !== null,
    };
    try {
      const { number, key } = await makeOrder(content);
      setOrdered(bought);
      changeBag((stored) => removeFromBag(stored, items.map(({ sizeId }) => sizeId)));
      window.location.assign(`/pedidos/${number}#${key}`);
      // The button stays off while the browser leaves the page.
      return;
    } catch (error) {
      if (error instanceof ApiError) setProblems(error.fields as typeof problems);
      const code = codeOf(error);
      if (isStale(code)) await revalidate();
      if (code === "signed_out") {
        const account = await readPerson();
        // Someone else's data leaves the form. Whoever only signed out goes on with their own.
        if (account && kept) leaveAccount(kept);
        if (account) keepIn(account);
        else setKept(null);
      }
      if (code === "price_changed" || code === "no_shipping") await askAgain();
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
    const back = () => {
      setSending(false);
      setOrdered(null);
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  if (lines && bought.length === 0) {
    return (
      <SitePage site={site} isPurchase>
        <Notice title={lines.length === 0 ? "Sua sacola está vazia" : "Nada na sacola pode ser comprado agora"}>
          {failure && <p role="alert">{failure}</p>}
          <a className="button" href="/velas">
            Ver as velas
          </a>
          {lines.length > 0 && (
            <a className="text-link" href="/sacola">
              Abrir a sacola
            </a>
          )}
        </Notice>
      </SitePage>
    );
  }

  return (
    <SitePage site={site} isPurchase>
      <div className="checkout">
        <h1>Sua compra</h1>
        <TestNotice />
        <noscript>
          <p>Para comprar pelo site, ligue o JavaScript do navegador. Se preferir, peça pelo WhatsApp.</p>
        </noscript>
        <div className="checkout-account" aria-live="polite">
          {kept ? (
            <>
              <p>
                Comprando com a conta de {kept.name}, {kept.email}. O pedido fica guardado nela.
              </p>
              <button type="button" className="text-link" onClick={() => leaveAccount(kept)}>
                Comprar sem esta conta
              </button>
            </>
          ) : person.state === "in" ? (
            <button type="button" className="text-link" onClick={() => keepIn(person.account)}>
              Usar a conta {person.account.email}
            </button>
          ) : (
            person.state === "out" && (
              <p>
                Já tem conta? <a href={signInToBuy}>Entrar</a>. Sem conta, é só preencher abaixo.
              </p>
            )
          )}
        </div>
        <form ref={formElement} onSubmit={submit} noValidate>
          <div className="checkout-form">
            <fieldset disabled={!ready}>
              <legend>Seus dados</legend>
              <Field label="Nome completo" autoComplete="name" {...field("name")} />
              <Field
                label="Email"
                type="email"
                autoComplete="email"
                readOnly={kept !== null}
                hint={kept ? "O email da sua conta." : undefined}
                {...field("email")}
              />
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
            {pickupDays !== null && (
              <fieldset disabled={!ready}>
                <legend>Como receber</legend>
                <div className="shipping">
                  <label className="shipping-option">
                    <input type="radio" name="delivery" checked={!pickup} onChange={() => choose("carrier")} />
                    <span>Receber em casa</span>
                  </label>
                  <label className="shipping-option">
                    <input type="radio" name="delivery" checked={pickup} onChange={() => choose("pickup")} />
                    <span>
                      Retirar em Florianópolis
                      <small>{readyIn(pickupDays)}, em lugar e horário combinados pelo WhatsApp</small>
                    </span>
                    <strong>Grátis</strong>
                  </label>
                </div>
              </fieldset>
            )}
            {!pickup && (
              <>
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
                        <p>{orderProblem(shipping.code)}</p>
                        <div className="checkout-help">
                          <button type="button" className="text-link" onClick={askAgain}>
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
                          <small>até {workingDays(days)}</small>
                        </span>
                        <strong>{formatPrice(cents)}</strong>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
            {site.store?.cards && (
              <fieldset disabled={!ready}>
                <legend>Pagamento</legend>
                <div className="shipping">
                  <label className="shipping-option">
                    <input type="radio" name="payment" checked={payment === "pix"} onChange={() => setWayToPay("pix")} />
                    <span>Pix</span>
                  </label>
                  <label className="shipping-option">
                    <input type="radio" name="payment" checked={payment === "card"} onChange={() => setWayToPay("card")} />
                    <span>
                      Cartão
                      <small>em até {mostInstallments} vezes. Os dados do cartão são pedidos no próximo passo</small>
                    </span>
                  </label>
                </div>
              </fieldset>
            )}
          </div>

          <section className="checkout-summary" aria-labelledby="summary">
            <h2 id="summary">Resumo</h2>
            <ul className="bought">
              {lines?.map((line) => (
                <BoughtLine key={line.id} line={line} />
              ))}
            </ul>
            <a className="text-link" href="/sacola">
              Mudar a sacola
            </a>
            <dl className="totals" aria-live="polite">
              <dt>{candles(unitsOf(bought))}</dt>
              <dd>{formatPrice(itemsCents)}</dd>
              <dt>{pickup ? "Retirada" : "Entrega"}</dt>
              <dd>{pickup ? "grátis" : option ? formatPrice(option.priceCents) : "a calcular"}</dd>
              <dt className="total">Total</dt>
              <dd className="total">{shippingCents === undefined ? "–" : formatPrice(itemsCents + shippingCents)}</dd>
            </dl>
            {failure && (
              <p ref={failureElement} className="checkout-failure" role="alert" tabIndex={-1}>
                {failure}
              </p>
            )}
            <button type="submit" className="button" disabled={sending || !lines}>
              {sending ? "Preparando o pedido…" : payment === "card" ? "Pagar com cartão" : "Pagar com Pix"}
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

function BoughtLine({ line }: { line: BagLine }) {
  const { candle, size } = line;
  return (
    <li>
      {size ? <CandlePhoto photo={size.photo} eager /> : <span className="frame" />}
      <p>
        <strong>{candle?.name ?? "Vela que saiu do site"}</strong>
        {"quantity" in line && `${line.quantity} × ${line.size.label}`}
        <LineNote line={line} />
      </p>
    </li>
  );
}
