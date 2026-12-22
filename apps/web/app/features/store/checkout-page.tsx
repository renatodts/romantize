import {
  type Account,
  addressFields,
  addressLimit,
  type CustomerField,
  type Delivery,
  type FieldProblem,
  formatPrice,
  mostInstallments,
  type OrderAccess,
  type OrderForm,
  readyIn,
  type SavedAddress,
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
import { AddressFields } from "./address-fields";
import { type BagLine, buyable, candles, removeFromBag, totalOf, unitsOf } from "./bag";
import { LineNote } from "./bag-contents";
import {
  createRequestKeys,
  emptyAddress,
  emptyForm,
  type OrderContent,
  orderProblem,
  problemText,
  startingAddress,
  tidy,
  tidyForm,
  withAccount,
  withoutAccount,
  withoutAddress,
} from "./checkout";
import { Field } from "./field";
import { TestNotice } from "./test-notice";
import { changeBag, useBag } from "./use-bag";
import { useCep } from "./use-cep";
import { codeOf, isStale, useShipping } from "./use-shipping";

export function CheckoutPage({ site }: { site: SiteCatalog }) {
  const [form, setForm] = useState(emptyForm);
  const [problems, setProblems] = useState<Partial<Record<CustomerField, FieldProblem>>>({});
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
  const [keys] = useState(() => createRequestKeys(() => crypto.randomUUID()));
  const { cep, cepNote, putAddress, markTyped } = useCep(form, setForm, () =>
    setProblems(({ street, district, city, state, ...rest }) => rest),
  );

  /** Who is signed in, and whether this order goes to their account. Unread, the purchase needs no account. */
  const [person, setPerson] = useState<AccountView>({ state: "loading" });
  const [kept, setKept] = useState<Account | null>(null);
  /** The saved address that was chosen, or none when one is typed. */
  const [saved, setSaved] = useState<SavedAddress | null>(null);
  const [remember, setRemember] = useState(true);
  const latestForm = useRef(form);
  latestForm.current = form;

  function chooseAddress(address: SavedAddress | null) {
    setSaved(address);
    putAddress(address ?? undefined);
    setProblems((current) =>
      Object.fromEntries(Object.entries(current).filter(([name]) => !(addressFields as readonly string[]).includes(name))),
    );
    setFailure(undefined);
  }

  function keepIn(account: Account) {
    setKept(account);
    setForm((current) => withAccount(current, account));
    setProblems(({ email, ...rest }) => rest);
    const address = startingAddress(latestForm.current, account);
    if (address) chooseAddress(address);
  }
  function leaveAccount(account: Account) {
    setKept(null);
    // Another account may come in before the page is drawn again, and it reads this.
    latestForm.current = { ...withoutAccount(latestForm.current, account), ...(saved ? emptyAddress : {}) };
    setForm(latestForm.current);
    if (saved) chooseAddress(null);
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

  // A price is of one CEP.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only another CEP changes it
  useEffect(() => setShippingId(undefined), [cep]);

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
      remember: kept !== null && remember,
    };
    try {
      const { number, key } = await makeOrder(content);
      setOrdered(bought);
      changeBag((stored) => removeFromBag(stored, items.map(({ sizeId }) => sizeId)));
      window.location.assign(`/pedidos/${number}#${key}`);
      // The button stays off while the browser leaves the page.
      return;
    } catch (error) {
      if (error instanceof ApiError) {
        const { fields } = error;
        setProblems(fields as typeof problems);
        // Its fields open, for the wrong one to be corrected.
        if (addressFields.some((name) => fields[name])) setSaved(null);
      }
      const code = codeOf(error);
      if (isStale(code)) await revalidate();
      if (code === "signed_out") {
        const account = await readPerson();
        // Someone else's data leaves the form. Whoever only signed out goes on with their own.
        if (account && kept) leaveAccount(kept);
        if (account) keepIn(account);
        else {
          setKept(null);
          setSaved(null);
        }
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

  const newAddress = !pickup && !saved;
  const somethingNew = newAddress || !kept?.whatsapp || !kept.cpf;
  const isFull = newAddress && (kept?.addresses.length ?? 0) >= addressLimit;

  return (
    <SitePage site={site} isPurchase>
      <div className="checkout">
        <h1>Sua compra</h1>
        {site.store?.test && <TestNotice />}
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
                  {kept && kept.addresses.length > 0 && (
                    <div className="shipping">
                      {kept.addresses.map((address) => (
                        <label key={address.id} className="shipping-option">
                          <input
                            type="radio"
                            name="address"
                            checked={saved?.id === address.id}
                            onChange={() => chooseAddress(address)}
                          />
                          <span>
                            {address.street}, {address.number} {address.complement}
                            <small>
                              {address.district}, {address.city}, {address.state}, CEP {address.cep}
                            </small>
                          </span>
                        </label>
                      ))}
                      <label className="shipping-option">
                        <input type="radio" name="address" checked={!saved} onChange={() => chooseAddress(null)} />
                        <span>Outro endereço</span>
                      </label>
                    </div>
                  )}
                  {!saved && <AddressFields field={field} cepNote={cepNote} />}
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
            {kept && somethingNew && (
              <label className="shipping-option">
                <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                <span>
                  Guardar estes dados na minha conta
                  {isFull && <small>Ela já tem {addressLimit} endereços, então este não entra.</small>}
                </span>
              </label>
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
