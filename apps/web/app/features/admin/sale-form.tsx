import {
  type AskedSale,
  bagLimits,
  type CustomerForm,
  type FieldProblem,
  formatPrice,
  type MessageForm,
  messageKind,
  type SaleFormStart,
  type ShippingQuote,
  type TeamSaleDetail,
} from "@romantize/core";
import { ArrowLeft, ChevronDown, CircleCheck, Mail, MessageCircle, Minus, Plus, Store, Truck, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigate, useOutletContext } from "react-router";
import { toast } from "sonner";
import { useCep } from "../store/use-cep";
import { useShipping } from "../store/use-shipping";
import { ApiError, api } from "./api";
import { CardMenu, type MenuItem } from "./card-menu";
import { ContactField } from "./contact-field";
import { messageOf, whyFailed } from "./message-words";
import {
  type After,
  afterNames,
  aftersOf,
  candleOf,
  candleProblem,
  type Draft,
  draftOf,
  formFieldProblem,
  formOf,
  formProblem,
  isSettled,
  keptByCrm,
  listOf,
  missingOf,
  sumOf,
  tidyField,
  tidyMoney,
  whyRefused,
  withOption,
  withQuantity,
  withQuote,
} from "./new-sale-words";
import { Choice, Hint } from "./purchase-frame";
import { LeaveGuard } from "./save";
import { TextField } from "./text-field";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Field, FieldError, FieldLabel } from "./ui/field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import type { BoardTools, OpenedBy } from "./use-dialog";
import { useIsWide } from "./use-wide";
import { errorMessage, fieldMessage } from "./words";

interface SaleFormProps {
  start: SaleFormStart;
  /** The sale that is changed. */
  sale?: string;
  /** The refused request that is corrected. */
  request?: string;
}

/** Fields side by side on a computer, each row its own way, and in one grid on a phone. */
const row = "max-lg:contents lg:grid lg:gap-2.5";
const look =
  "[&_[data-slot=input]]:h-11 [&_[data-slot=input]]:bg-card lg:[&_[data-slot=input]]:h-[38px] lg:[&_[data-slot=input]]:text-[14.5px] [&_[data-slot=field]]:gap-1.5 [&_[data-slot=field-label]]:text-sm [&_[data-slot=field-label]]:font-normal";
const heading = "text-[15px] font-semibold";

const questionOf = ({ sale, request }: SaleFormProps) => new URLSearchParams({ ...(sale && { sale }), ...(request && { request }) });

/** Everything that is known of a purchase, over the board: to make it, to correct one that was refused, or to change it. */
export function SaleFormDialog(props: SaleFormProps) {
  const { sale } = props;
  const isChange = sale !== undefined;
  const { refresh } = useOutletContext<BoardTools>();
  const navigate = useNavigate();
  const { state, search } = useLocation();
  const { fromBoard } = (state ?? {}) as OpenedBy;
  const isWide = useIsWide();
  const [start, setStart] = useState(props.start);
  // The address goes in after, so that its CEP does not write over it.
  const [first, setFirst] = useState(() => draftOf(props.start.known));
  const [draft, setDraft] = useState<Draft>(() => ({ ...first, cep: "" }));
  const [fields, setFields] = useState<Record<string, FieldProblem>>({});
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [isSent, setSent] = useState(false);
  const [sending, setSending] = useState<After | "save">();
  /** Where to go once there is nothing to lose. */
  const [leave, setLeave] = useState<() => void>();
  /** The request, so that trying again is not another one. */
  const id = useRef(crypto.randomUUID());
  const [replaces, setReplaces] = useState(props.request);
  const form = useRef<HTMLFormElement>(null);

  const { known } = start;
  const { cep, cepNote, putAddress, markTyped } = useCep(draft, setDraft, () => setFields(({ street, district, city, state: _, ...rest }) => rest));
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what the form starts with
  useEffect(() => putAddress(first), [first]);
  useEffect(() => leave?.(), [leave]);

  const sum = sumOf(draft, start);
  const isPickup = draft.delivery === "pickup";
  const { shipping, askAgain } = useShipping(draft.items, sum.itemsCents, isPickup ? null : cep, async (wanted) => ({
    ...(await api.post<ShippingQuote>("/admin/sales/quotes", wanted)),
    // This form has its own prices, and nothing else on the page is read again for them.
    itemsCents: sum.itemsCents,
  }));
  const options = shipping.state === "ready" ? shipping.quote.options : [];
  useEffect(() => {
    if (shipping.state === "ready") setDraft((current) => withQuote(current, shipping.quote.options));
  }, [shipping]);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(first);
  const change = (part: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...part }));
    setFields((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !(field in part) && !("email" in part && field === "whatsapp"))));
    setFailure(undefined);
  };
  const problemOf = (field: string) => formFieldProblem(field, fields[field]) ?? fieldMessage(field, fields[field]);
  const text = (field: keyof CustomerForm) => {
    // The CRM owns what it already has of somebody.
    const isClosed = isChange && (field === "name" || field === "whatsapp" || field === "email") && Boolean(known?.[field]);
    return {
      name: field,
      autoComplete: "off",
      value: draft[field],
      problem: problemOf(field),
      readOnly: isClosed,
      ...(isClosed && { className: "[&_input]:bg-muted! [&_input]:text-muted-foreground" }),
      onValue(value: string) {
        markTyped(field);
        change({ [field]: value });
      },
      onBlur: () => setDraft((current) => ({ ...current, [field]: tidyField(field, current[field]) })),
    };
  };
  const money = (field: "discount" | "shipping") => ({
    inputMode: "decimal" as const,
    autoComplete: "off",
    value: draft[field],
    onValue: (value: string) => change({ [field]: value, ...(field === "shipping" && { isQuoted: false }) }),
    onBlur: () => setDraft((current) => ({ ...current, [field]: tidyMoney(current[field]) })),
  });

  const home = { pathname: isChange ? `/admin/pedidos/venda/${sale}` : "/admin/pedidos", search };
  const close = () => void (fromBoard ? navigate(-1) : navigate(home, { replace: true }));
  const openSale = (of: string, opened: OpenedBy = {}) =>
    void navigate({ pathname: `/admin/pedidos/venda/${of}`, search }, { replace: true, state: { fromBoard: true, ...opened } satisfies OpenedBy });

  /** Takes the prices and the sale as they are now. `keep`: what was typed stays. */
  async function readAgain(keep: boolean) {
    const now = await api.get<SaleFormStart>(`/admin/sales/form?${questionOf({ ...props, request: replaces })}`).catch(() => null);
    if (!now) return;
    setStart(now);
    if (keep) return;
    const again = draftOf(now.known);
    setFirst(again);
    setDraft(again);
  }

  function focusOnProblem() {
    requestAnimationFrame(() => (form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.current?.querySelector<HTMLElement>("[data-failure]"))?.focus());
  }

  async function send(after: After | "save") {
    if (sending) return;
    setTried(true);
    setFailure(undefined);
    if (Object.keys(sum.problems).length > 0) return focusOnProblem();
    setSending(after);
    setFields({});
    const body = formOf(draft, sum, { id: id.current, version: known?.version, replaces });
    try {
      const answer = await api.post<AskedSale>(isChange ? `/admin/sales/${sale}/change` : "/admin/sales", body);
      if (answer.state !== "refused") {
        const go = await finish(answer, after, body);
        await refresh();
        return setLeave(() => go);
      }
      id.current = crypto.randomUUID();
      // It stayed on the board in the place of the one it corrects.
      if (answer.kept) setReplaces(answer.id);
      setFailure(`${whyRefused(isChange ? "change" : "create", answer)} Nada foi salvo.`);
      if (answer.problem === "sale_changed") await readAgain(false);
      void refresh();
    } catch (error) {
      const { status, code, fields: wrong } = error instanceof ApiError ? error : new ApiError(0, "offline");
      if (isSettled(status, code)) id.current = crypto.randomUUID();
      setSent(code === "request_reused");
      setFields(wrong);
      setFailure(formProblem(code) ?? errorMessage(error));
      if (["price_changed", "sold_out", "not_for_sale"].includes(code)) await readAgain(true);
    }
    setSending(undefined);
    focusOnProblem();
  }

  /** What comes after the CRM answered. Says what happened, and tells where the page goes. */
  async function finish({ state: how, sale: made }: AskedSale, after: After | "save", typed: ReturnType<typeof formOf>) {
    if (how === "waiting" || !made) {
      const isOver = how !== "waiting";
      toast.warning(isOver ? "O CRM recebeu o pedido." : "O CRM não respondeu ainda.", {
        description: isOver ? undefined : `A loja pergunta de novo sozinha, e o quadro mostra como ficou.${after === "save" || after === "only" ? "" : " Nada foi enviado para o cliente."}`,
        duration: 10_000,
      });
      return close;
    }
    if (after === "save") {
      toast.success("Venda salva.");
      return close;
    }
    const path = `/admin/sales/${made}`;
    const found = await api.get<TeamSaleDetail>(path).catch(() => null);
    if (!found) {
      toast.success("Venda criada.", { description: after === "only" ? undefined : "O link não foi enviado." });
      return () => openSale(made);
    }
    const { card } = found;
    // Somebody has to say who it is, before anything goes to them.
    if (card.typed) {
      toast.warning("Venda criada, mas o CRM tem outro contato.", { description: "Nada foi enviado. Confira se é a mesma pessoa." });
      return () => openSale(made);
    }
    const description = keptByCrm(typed, card) ?? undefined;
    if (after === "paid") {
      const paid = await api.post<{ order: number }>(`${path}/complete`).catch(() => null);
      if (paid) {
        toast.success(`Pedido ${paid.order} criado, já pago.`, { description });
        return () => void navigate({ pathname: `/admin/pedidos/${paid.order}`, search }, { replace: true, state: { fromBoard: true } satisfies OpenedBy });
      }
      toast.warning("Venda criada.", { description: "O pedido pago ainda não saiu. O quadro mostra o que falta." });
      return () => openSale(made);
    }
    if (after === "crm" || after === "email") {
      const kind = messageKind(card);
      const message: MessageForm = { id: crypto.randomUUID(), kind, channel: after, text: messageOf(card, kind).text };
      try {
        const { messages } = await api.post<TeamSaleDetail>(`${path}/messages`, message);
        const sent = messages.find((one) => one.id === message.id);
        if (sent && sent.state !== "sent" && sent.state !== "waiting") {
          const why = sent.state === "failed" ? whyFailed(sent) : "O CRM não confirmou o envio.";
          toast.error(`Venda criada, mas o link não foi enviado.`, { description: why });
          return () => openSale(made);
        }
        toast.success(after === "email" ? "Venda criada. O link sai por email em instantes." : "Venda criada, e o link foi enviado.", { description });
        return close;
      } catch (error) {
        toast.error("Venda criada, mas o link não foi enviado.", { description: errorMessage(error) });
        return () => openSale(made);
      }
    }
    toast.success("Venda criada.", { description });
    return after === "open" ? () => openSale(made, { panel: "complete", channel: "whatsapp" }) : close;
  }

  const [main = "only", ...others] = aftersOf(draft, start.whatsappBy);
  const missing = missingOf(draft);
  const title = isChange ? "Editar venda" : props.request ? "Corrigir pedido" : "Novo pedido";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(isChange ? "save" : main);
  };
  const choice = (delivery: Draft["delivery"], name: string, Icon: typeof Truck) => (
    <button
      type="button"
      aria-pressed={draft.delivery === delivery}
      onClick={() => change({ delivery })}
      className={cn(
        "flex h-11 items-center gap-1.5 px-3 text-[15px] outline-none focus-visible:bg-accent lg:h-9 [&_svg]:size-[18px]",
        draft.delivery === delivery && "bg-primary text-primary-foreground focus-visible:bg-primary/90",
      )}
    >
      <Icon aria-hidden="true" /> {name}
    </button>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && close()}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest("[data-sonner-toaster]")) event.preventDefault();
        }}
        className="flex h-dvh max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 leading-[1.4] sm:max-w-none lg:h-auto lg:max-h-[calc(100svh-2.5rem)] lg:w-[calc(100%-3rem)] lg:max-w-[1100px] lg:rounded-[14px] lg:shadow-[0_20px_60px_#0005]"
      >
        <LeaveGuard when={isDirty && !leave} />
        <form ref={form} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-2.5 border-b max-lg:px-2 max-lg:py-2.5 lg:px-6 lg:pt-4 lg:pb-[13px]">
            <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 lg:hidden" onClick={close} aria-label="Voltar para os pedidos">
              <ArrowLeft className="size-[18px]" />
            </Button>
            <DialogTitle className="min-w-0 truncate text-lg leading-tight lg:text-[22px] lg:tracking-tight">{title}</DialogTitle>
            <DialogDescription className="sr-only">O que se sabe da compra. O que ficar vazio, o cliente completa.</DialogDescription>
            {start.test && (
              <span title="Nada é cobrado, e nada precisa ser enviado de verdade." className="shrink-0 rounded-full border px-2 py-px text-xs font-medium text-muted-foreground">
                teste
              </span>
            )}
            <Button type="button" variant="ghost" size="icon" className="-mr-2.5 ml-auto shrink-0 max-lg:hidden" onClick={close} aria-label="Fechar">
              <X className="size-[18px]" />
            </Button>
          </header>
          <fieldset disabled={sending !== undefined} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[1.25fr_1fr]", look)}>
            <div className="grid content-start gap-3.5 p-4 lg:px-6 lg:py-5">
              <h3 className={heading}>Cliente</h3>
              <div className="grid gap-3 max-lg:grid-cols-6 lg:gap-4">
                <div className={cn(row, "lg:grid-cols-[1fr_1.3fr]")}>
                  <ContactField
                    {...text("whatsapp")}
                    field="whatsapp"
                    label="WhatsApp"
                    type="tel"
                    className={cn("max-lg:col-span-6", text("whatsapp").className)}
                    onChoose={({ id: contactId, name, whatsapp, email }) => change(chosen(contactId, name, whatsapp, email))}
                  />
                  <ContactField
                    {...text("name")}
                    field="name"
                    label="Nome"
                    className={cn("max-lg:col-span-6", text("name").className)}
                    onChoose={({ id: contactId, name, whatsapp, email }) => change(chosen(contactId, name, whatsapp, email))}
                  />
                </div>
                <div className={cn(row, "lg:grid-cols-[1.3fr_1fr]")}>
                  <TextField {...text("email")} label="Email" type="email" className={cn("max-lg:col-span-6", text("email").className)} />
                  <TextField {...text("cpf")} label="CPF" inputMode="numeric" placeholder="O cliente completa" className="max-lg:col-span-6" />
                </div>
              </div>
              {isChange && (known?.name || known?.whatsapp || known?.email) && <Hint>Nome, WhatsApp e email que já existem são corrigidos no CRM.</Hint>}
              <h3 className={cn(heading, "mt-1.5")}>Entrega</h3>
              {start.pickup && (
                <div role="group" aria-label="Como chega" className="flex w-fit overflow-hidden rounded-lg border bg-card">
                  {choice("carrier", "Envio", Truck)}
                  {choice("pickup", "Retirada", Store)}
                </div>
              )}
              {isPickup ? (
                <Hint>O cliente retira em Florianópolis, sem pagar frete.</Hint>
              ) : (
                <div className="grid gap-3 max-lg:grid-cols-6 lg:gap-4">
                  <div className={cn(row, "lg:grid-cols-[1fr_2fr_0.8fr]")}>
                    <TextField {...text("cep")} label="CEP" inputMode="numeric" hint={cepNote} className="max-lg:col-span-3" />
                    <TextField {...text("street")} label="Rua" className="max-lg:col-span-6" />
                    <TextField {...text("number")} label="Número" className="max-lg:col-span-2" />
                  </div>
                  <div className={cn(row, "lg:grid-cols-[1fr_1fr_1fr_0.5fr]")}>
                    <TextField {...text("complement")} label="Complemento" placeholder="Opcional" className="max-lg:col-span-4" />
                    <TextField {...text("district")} label="Bairro" className="max-lg:col-span-6" />
                    <TextField {...text("city")} label="Cidade" className="max-lg:col-span-4" />
                    <TextField {...text("state")} label="UF" maxLength={2} className="max-lg:col-span-2" />
                  </div>
                  <div className={cn(row, "lg:grid-cols-[1.6fr_1fr]")}>
                    <Carrier
                      waits={!cep ? "Preencha o CEP para ver" : draft.items.length === 0 ? "Escolha as velas para ver" : shipping.state === "failed" ? "Não deu para calcular agora" : shipping.state === "ready" ? undefined : "Calculando…"}
                      isFailed={shipping.state === "failed"}
                      onRetry={() => void askAgain()}
                      options={options}
                      chosen={draft.shippingId}
                      onChoose={(shippingId) => {
                        setDraft((current) => withOption(current, options.find((option) => option.id === shippingId)));
                        setFailure(undefined);
                      }}
                    />
                    <TextField
                      {...money("shipping")}
                      label="Frete cobrado"
                      placeholder={draft.received ? "R$ 0" : "O cliente paga"}
                      problem={tried ? (sum.problems.shippingCents ?? problemOf("shippingCents")) : undefined}
                      className="max-lg:col-span-6"
                    />
                  </div>
                </div>
              )}
              <p className="text-[13.5px] text-muted-foreground">O que ficar vazio, o cliente completa pelo link. CPF e endereço ficam só na loja.</p>
            </div>
            <div className="grid content-start gap-3.5 border-t p-4 lg:border-t-0 lg:bg-muted lg:px-6 lg:py-5">
              <h3 className={heading}>Velas</h3>
              <Candles start={start} draft={draft} isChange={isChange} problem={problemOf("items")} onChange={(items) => change({ items })} />
              <dl className="grid gap-2.5 border-t lg:gap-[9px] pt-3 text-[15px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Desconto</dt>
                  <dd className="flex min-w-0 items-center gap-1">
                    {sum.discountCents > 0 && <span aria-hidden="true">−</span>}
                    <Discount {...money("discount")} problem={tried || draft.discount ? (sum.problems.discountCents ?? problemOf("discountCents")) : undefined} />
                  </dd>
                </div>
                {(tried || draft.discount) && sum.problems.discountCents && <dd className="text-right text-sm text-destructive">{sum.problems.discountCents}</dd>}
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Frete</dt>
                  <dd className="text-right">
                    {isPickup ? "Retirada" : sum.shippingCents !== null ? formatPrice(sum.shippingCents) : draft.received ? "Não cobrado" : "O cliente escolhe e paga"}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="text-lg font-semibold" aria-live="polite">{formatPrice(sum.totalCents)}</dd>
                </div>
              </dl>
              {!isChange && (
                <>
                  <h3 className={cn(heading, "mt-1.5")}>Pagamento</h3>
                  <div role="radiogroup" aria-label="Pagamento" className="grid gap-3 lg:gap-[17px]">
                    <Choice name="received" checked={!draft.received} onCheck={() => change({ received: false })} title="Enviar o link para pagar" detail="Pix ou cartão, pela loja" />
                    <Choice name="received" checked={draft.received} onCheck={() => change({ received: true })} title="Já recebi por fora" detail="O pedido nasce pago" />
                  </div>
                  {draft.received && (
                    <Hint>
                      {missing.length === 0
                        ? "O pedido vai direto para “A preparar”, e o cliente recebe o email de pedido pago."
                        : `Falta ${listOf(missing)}. O cliente completa pelo link, e o pedido nasce pago.`}
                    </Hint>
                  )}
                </>
              )}
              {isChange && <Hint>Ao salvar uma mudança, o link do cliente mostra os novos valores e vale por mais 30 dias.</Hint>}
            </div>
          </fieldset>
          {failure && (
            <div data-failure tabIndex={-1} className="border-t bg-card px-4 pt-3 outline-none lg:px-6">
              <Alert variant="destructive">
                <AlertDescription>
                  <p>{failure}</p>
                  {isSent && (
                    <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setLeave(() => close)}>
                      Ver no quadro
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            </div>
          )}
          <footer className={cn("flex gap-2.5 bg-card px-4 pt-3 pb-5 lg:px-6 lg:py-3.5", !failure && "border-t")}>
            <Button type="button" variant="outline" className="h-10 border-input bg-card px-[11px] tracking-[-0.01em] max-lg:hidden" disabled={sending !== undefined} onClick={close}>
              Cancelar
            </Button>
            <span className="flex min-w-0 flex-1 lg:ml-auto lg:flex-none">
              <Button type="submit" disabled={sending !== undefined} className={cn("h-11 min-w-0 flex-1 px-3 lg:h-10", !isChange && others.length > 0 && "rounded-r-none")}>
                <span className="truncate">{sending ? (isChange ? "Salvando…" : "Criando…") : isChange ? "Salvar" : afterNames[main]}</span>
              </Button>
              {!isChange && others.length > 0 && (
                <CardMenu title="Criar de outro jeito" items={others.map((after) => afterItem(after, () => void send(after)))} width={isWide ? () => 260 : undefined}>
                  <Button
                    type="button"
                    aria-label="Criar de outro jeito"
                    disabled={sending !== undefined}
                    className="h-11 w-11 shrink-0 rounded-l-none border-l border-white/30 px-0 lg:h-10 lg:w-10"
                  >
                    <ChevronDown />
                  </Button>
                </CardMenu>
              )}
            </span>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );

  /** A known contact fills in what the CRM has of it. What it lacks stays as it was typed. */
  function chosen(contactId: string, name: string, whatsapp: string, email: string): Partial<Draft> {
    return {
      contactId,
      ...(name && { name }),
      ...(whatsapp && { whatsapp: tidyField("whatsapp", whatsapp.replace(/^55/, "")) }),
      ...(email && { email }),
    };
  }
}

const afterIcons: Partial<Record<After, React.ReactNode>> = { email: <Mail />, crm: <MessageCircle />, open: <MessageCircle /> };
const afterItem = (after: After, onSelect: () => void): MenuItem => ({
  key: after,
  icon: afterIcons[after] ?? <CircleCheck />,
  title: afterNames[after],
  onSelect,
});

interface CarrierProps {
  options: ShippingQuote["options"];
  chosen: string;
  onChoose: (id: string) => void;
  /** Why there is nothing to choose yet. */
  waits: string | undefined;
  isFailed: boolean;
  onRetry: () => void;
}

function Carrier({ options, chosen, onChoose, waits, isFailed, onRetry }: CarrierProps) {
  const id = useId();
  return (
    <Field className="max-lg:col-span-6 [&_[data-slot=native-select-wrapper]]:w-full [&_svg]:text-foreground [&_svg]:opacity-100">
      <FieldLabel htmlFor={id}>Envio</FieldLabel>
      <NativeSelect
        id={id}
        value={waits ? "" : chosen}
        disabled={waits !== undefined}
        onChange={(event) => onChoose(event.target.value)}
        className="h-11 bg-card text-base lg:h-[38px] lg:text-[14.5px]"
      >
        <NativeSelectOption value="">{waits ?? "O cliente escolhe"}</NativeSelectOption>
        {options.map(({ id: value, name, priceCents }) => (
          <NativeSelectOption key={value} value={value}>
            {name}, {formatPrice(priceCents)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {isFailed && (
        <Button type="button" variant="link" className="h-auto justify-start p-0 text-sm" onClick={onRetry}>
          Calcular de novo
        </Button>
      )}
    </Field>
  );
}

/** Looks like the other values, with a line to type on. */
function Discount({ onValue, problem, ...input }: { value: string; onValue: (value: string) => void; onBlur: () => void; inputMode: "decimal"; autoComplete: string; problem?: string }) {
  return (
    <input
      {...input}
      aria-label="Desconto"
      aria-invalid={Boolean(problem)}
      placeholder="R$ 0"
      onChange={(event) => onValue(event.target.value)}
      className="field-sizing-content min-w-12 rounded-sm border-b border-input bg-transparent py-1.5 text-right text-base outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive lg:h-[21px] lg:py-0 lg:text-[15px]"
    />
  );
}

interface CandlesProps {
  start: SaleFormStart;
  draft: Draft;
  isChange: boolean;
  problem: string | undefined;
  onChange: (items: Draft["items"]) => void;
}

function Candles({ start, draft: { items, received }, isChange, problem, onChange }: CandlesProps) {
  const [add, setAdd] = useState<HTMLElement | null>(null);
  const isFree = received || isChange;
  const others: MenuItem[] = start.candles
    .filter(({ sizeId }) => !items.some((item) => item.sizeId === sizeId))
    .map((candle) => {
      const { sizeId, name, size, priceCents, available } = candle;
      const off = candleProblem(candle, 1, { received, isChange });
      const left = available === null ? "feita sob encomenda" : available === 1 ? "1 no estoque" : `${Math.max(available, 0)} no estoque`;
      return {
        key: sizeId,
        icon: <Plus />,
        title: `${name}, ${size}`,
        detail: `${formatPrice(priceCents)} · ${candle.sale === "off" ? "fora do site" : left}`,
        off: off !== undefined || (isChange && candle.sale === "off"),
        onSelect: () => onChange(withQuantity(items, sizeId, 1)),
      };
    });
  return (
    <>
      {items.length > 0 && (
        <ul className="grid gap-3 lg:gap-4">
          {items.map(({ sizeId, quantity }) => {
            const candle = candleOf(start, sizeId);
            const name = `${candle.name}, ${candle.size}`;
            const wrong = candleProblem(candle, quantity, { received, isChange });
            const step = (by: number) => onChange(withQuantity(items, sizeId, quantity + by));
            const button = "grid size-11 place-items-center outline-none focus-visible:bg-accent disabled:text-muted-foreground lg:h-[30px] lg:w-7 [&_svg]:size-3.5";
            return (
              <li key={sizeId} className="grid grid-cols-[minmax(0,1fr)_auto_4.75rem] items-center gap-x-2 text-[15px]">
                <span className="min-w-0 break-words">{name}</span>
                <span className="flex items-center rounded-lg border border-input bg-card">
                  <button type="button" className={button} aria-label={quantity === 1 ? `Tirar ${name}` : `Uma a menos de ${name}`} onClick={() => step(-1)}>
                    <Minus />
                  </button>
                  <output aria-label={`Quantidade de ${name}`} className="min-w-7 text-center">
                    {quantity}
                  </output>
                  <button type="button" className={button} aria-label={`Uma a mais de ${name}`} disabled={quantity >= bagLimits.units} onClick={() => step(1)}>
                    <Plus />
                  </button>
                </span>
                <strong className="text-right font-semibold">{formatPrice(candle.priceCents * quantity)}</strong>
                {wrong && <span className="col-span-3 text-sm text-destructive">{wrong}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <CardMenu title="Adicionar vela" items={others} width={() => add?.offsetWidth}>
        <Button
          ref={setAdd}
          type="button"
          variant="outline"
          aria-invalid={Boolean(problem)}
          disabled={others.length === 0 || items.length >= bagLimits.sizes}
          className="h-11 w-full border-input bg-card text-[15px] font-normal lg:h-[34px] lg:text-sm"
        >
          <Plus /> Adicionar vela
        </Button>
      </CardMenu>
      {problem && <FieldError>{problem}</FieldError>}
      {isFree && received && items.length === 0 && <Hint>Dá para escolher também o que acabou no estoque.</Hint>}
    </>
  );
}
