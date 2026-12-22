import { formatPrice, type LabelOffer, type SentForm, type TeamOrder, type TeamSaleDetail } from "@romantize/core";
import { type FormEvent, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "./api";
import { type Act, askOf, columnNames, hasReadyLabel, moveOf, type OrderPanel, othersOf, shortDay, whenDay } from "./card-words";
import { Box, Choice, Hint, InvoiceSwitch, MainButton, MainPlace, Notice } from "./purchase-frame";
import { SaveError, useSave } from "./save";
import { SendButton, TalkButton } from "./send-button";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { useRefund } from "./use-refund";

export interface PanelProps {
  current: TeamOrder;
  now: Date;
  /** Puts the order in the dialog as it is after a step. */
  onDone: (after: TeamOrder) => void;
  /** The same, for what is only a part of the step, which stays open. */
  onUpdate: (after: TeamOrder) => void;
  /** Reads the order again, because a step was refused or stopped half way. */
  onFail: (error: unknown) => Promise<void>;
  /** The money of its sale came, so this order is over and the sale waits again. */
  onReceived: () => void;
  open: (panel: OrderPanel) => void;
  /** Does at once what can be taken back at once. */
  act: (act: Act) => Promise<void>;
  busy: boolean;
  /** Only when the step was opened over the usual one. */
  onBack?: () => void;
}

/** Sends a step of an order, and leaves in the dialog how it is after it. */
function useStep({ current, onDone, onFail }: Pick<PanelProps, "current" | "onDone" | "onFail">) {
  const saver = useSave();
  const { save } = saver;
  const send = async (step: string, body: object, done: string) => {
    let refused: unknown;
    const after = await save(async () => {
      try {
        return await api.post<TeamOrder>(`/admin/orders/${current.order.number}/${step}`, body);
      } catch (error) {
        refused = error;
        throw error;
      }
    });
    if (after) {
      if (done) toast.success(done);
      onDone(after);
    } else {
      await onFail(refused);
    }
    return refused;
  };
  return { ...saver, send };
}

function Back({ onBack }: { onBack?: () => void }) {
  if (!onBack) return null;
  return (
    <Button type="button" variant="ghost" className="justify-self-start" onClick={onBack}>
      Voltar
    </Button>
  );
}

interface ConfirmProps extends PanelProps {
  title: string;
  text: ReactNode;
  confirm: string;
  step: string;
  body?: object;
  done: string;
  danger?: boolean;
  /** It is the next step, and not one that somebody chose. */
  isNext?: boolean;
  children?: ReactNode;
}

/** A step that only needs a yes. */
function Confirm({ title, text, confirm, step, body = {}, done, danger, isNext, children, ...props }: ConfirmProps) {
  const { send, saving, error } = useStep(props);
  return (
    <Box title={title} now={isNext}>
      <Hint>{text}</Hint>
      {children}
      <SaveError error={error} />
      <MainButton variant={danger ? "destructive" : "default"} disabled={saving} onClick={() => void send(step, body, done)}>
        {saving ? "Salvando…" : confirm}
      </MainButton>
      <Back onBack={props.onBack} />
    </Box>
  );
}

/** The other steps that fit, smaller than the next one. */
function Others({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:border-input [&>button]:bg-card">{children}</div>;
}

const otherNames: Partial<Record<OrderPanel, string>> = {
  delivered: "Já chegou",
  returned: "O pacote voltou",
  correct: "Corrigir o envio",
  undelivered: "Desfazer a entrega",
  send: "O pacote já saiu",
  collect: "O cliente já retirou",
  parcel: "O pacote voltou",
};

function OtherSteps({ current: { card }, open }: PanelProps) {
  const others = othersOf(card) as OrderPanel[];
  if (others.length === 0) return null;
  return (
    <Others>
      {others.map((panel) => (
        <Button key={panel} variant="outline" onClick={() => open(panel)}>
          {panel === "undelivered" && card.pickup ? "Desfazer a retirada" : otherNames[panel]}
        </Button>
      ))}
    </Others>
  );
}

export function Invoice(props: Pick<PanelProps, "current" | "onUpdate" | "onFail">) {
  const { send, saving, error } = useStep({ ...props, onDone: props.onUpdate });
  return (
    <>
      <InvoiceSwitch issued={props.current.card.invoiceIssued === true} disabled={saving} onChange={(issued) => void send("invoice", { issued }, "")} />
      <SaveError error={error} />
    </>
  );
}

function Pay(props: PanelProps) {
  const { card } = props.current;
  const message = askOf(card);
  return (
    <>
      <Box title={card.checking ? "o cartão está em análise" : "o cliente paga"} now>
        {card.checking && <Hint>A resposta chega sozinha, e o pedido vai para “{columnNames.paid}” se for aprovado. Até lá, nada mais pode ser pago.</Hint>}
        {message && (
          <>
            <Preview text={message.text} />
            <MainPlace>
              <SendButton card={card} message={message} label="Lembrar" large />
            </MainPlace>
          </>
        )}
      </Box>
      {moveOf(card, "paid").panel === "received" && (
        <Box title="O dinheiro já entrou por fora?">
          <Hint>O pagamento aberto no site é cancelado, para ninguém pagar duas vezes.</Hint>
          <Button variant="outline" className="border-input bg-card" onClick={() => props.open("received")}>
            Já recebi o pagamento
          </Button>
        </Box>
      )}
    </>
  );
}

export function Preview({ text }: { text: string }) {
  // What says nothing to a person stays out: the id and the key.
  return <p className="rounded-[10px] bg-[#e9f1e6] px-[13px] py-[11px] text-sm break-words">{text.replace(/https?:\/\/([^/\s]+\/[^/\s]+\/)\S+/, "$1…")}</p>;
}

function Received({ current: { card }, onFail, onReceived, onBack }: PanelProps) {
  const { save, saving, error } = useSave();
  async function mark() {
    let refused: unknown;
    const after = await save(() =>
      api.post<TeamSaleDetail>(`/admin/sales/${card.sale?.id}/received`, {}).catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (!after) return onFail(refused);
    toast.success("Pagamento registrado. Falta o cliente completar os dados.");
    onReceived();
  }
  return (
    <Box title="O dinheiro já entrou?">
      <Hint>
        O pagamento aberto no site é cancelado, para ninguém pagar duas vezes. Quando o link da venda for completado de novo, o pedido já
        nasce pago, sem cobrar nada.
      </Hint>
      <SaveError error={error} />
      <MainButton disabled={saving} onClick={() => void mark()}>
        {saving ? "Salvando…" : "Já recebi o pagamento"}
      </MainButton>
      <Back onBack={onBack} />
    </Box>
  );
}

function Expired({ current: { card } }: PanelProps) {
  const message = askOf(card);
  return (
    <Box title="o pedido não foi pago a tempo" now>
      <Hint>As velas deixaram de ficar reservadas. Se o cliente ainda quiser, ele faz a compra de novo pelo site.</Hint>
      {message && card.column && (
        <>
          <Preview text={message.text} />
          <MainPlace>
            <SendButton card={card} message={message} label="Escrever para" large />
          </MainPlace>
        </>
      )}
    </Box>
  );
}

const until = (day: string | null) => (day ? ` até ${shortDay(day)}` : "");

function Prepare(props: PanelProps) {
  const { act, busy } = props;
  const { card } = props.current;
  return (
    <Box title={`preparar${card.pickup ? " a retirada" : ""}${until(card.dueDay)}`} now>
      <Invoice {...props} />
      <MainButton disabled={busy} onClick={() => void act("prepare")}>
        {busy ? "Salvando…" : "Começar o preparo"}
      </MainButton>
      <Others>
        {card.pickup ? (
          <Button variant="outline" onClick={() => props.open("collect")}>
            O cliente já retirou
          </Button>
        ) : (
          <Button variant="outline" onClick={() => props.open("send")}>
            Ir direto para o envio
          </Button>
        )}
      </Others>
    </Box>
  );
}

/** The price of the label today, or why there is none. */
function useOffer(number: number, wanted: boolean) {
  const [offer, setOffer] = useState<LabelOffer>();
  const { save, error } = useSave();
  const read = useCallback(async () => {
    const found = await save(() => api.get<LabelOffer>(`/admin/orders/${number}/label`));
    if (found) setOffer(found);
  }, [save, number]);
  useEffect(() => {
    if (wanted) void read();
  }, [wanted, read]);
  return { offer, error, read };
}

function Send(props: PanelProps) {
  const { card } = props.current;
  if (card.askedAt) {
    return (
      <Box title="O pacote já saiu?">
        <Hint>O cliente pediu para cancelar. Registre só se o pacote já foi postado: ele fica em “{columnNames.canceling}” até você decidir.</Hint>
        <ByHand {...props} despite />
        <Back onBack={props.onBack} />
      </Box>
    );
  }
  return <Dispatch {...props} />;
}

/** Words, and more of them where there is room. */
const wideOnly = (words: string, more: string) => (
  <>
    {words}
    <span className="max-lg:hidden">{more}</span>
  </>
);

function Dispatch(props: PanelProps) {
  const { current } = props;
  const { card, shipment } = current;
  const isReady = hasReadyLabel(card);
  const canceling = shipment?.canceling === true;
  const [way, setWay] = useState<"label" | "hand">(canceling ? "hand" : "label");
  const { offer, error: noOffer, read } = useOffer(card.number, !isReady && !canceling);
  const name = useId();
  const labelDetail = isReady
    ? `${shipment?.service}, ${shipment?.provider === "simulated" ? "simulada" : "pronta"}. Ao postar, o pedido muda sozinho.`
    : offer
      ? wideOnly(`${offer.service}, ${formatPrice(offer.priceCents)}`, ` hoje. O cliente pagou ${formatPrice(offer.paidCents)}.`)
      : noOffer
        ? "Não dá para comprar agora."
        : "Consultando o preço…";
  return (
    <Box title={isReady ? "imprimir a etiqueta e postar" : `preparar o envio${until(card.dueDay)}`} now>
      <Invoice {...props} />
      {canceling ? (
        <Hint>A etiqueta está sendo cancelada, então não poste com ela. Quando o Melhor Envio confirmar, dá para comprar outra.</Hint>
      ) : (
        <>
          <Choice
            name={name}
            checked={way === "label"}
            onCheck={() => setWay("label")}
            title={isReady ? "Usar a etiqueta daqui" : shipment ? "Continuar a etiqueta" : "Comprar a etiqueta aqui"}
            detail={labelDetail}
          />
          <Choice name={name} checked={way === "hand"} onCheck={() => setWay("hand")} title="Já enviei por fora" detail={
              <>
                <span className="lg:hidden">Transportadora e código</span>
                <span className="max-lg:hidden">Informe a transportadora e o código.</span>
              </>
            }
          />
        </>
      )}
      {way === "label" && !canceling ? (
        isReady ? (
          <ReadyLabel {...props} />
        ) : (
          <>
            {shipment?.problem && (
              <p className="border-l-2 border-destructive pl-3 text-sm">
                {shipment.provider === "melhor-envio" ? "Melhor Envio: " : ""}
                {shipment.problem}
              </p>
            )}
            <SaveError error={noOffer} />
            {offer && <Buy {...props} offer={offer} read={read} />}
            {shipment && <Unlabel {...props} />}
          </>
        )
      ) : (
        <ByHand {...props} />
      )}
      <Back onBack={props.onBack} />
    </Box>
  );
}

function Buy(props: PanelProps & { offer: LabelOffer; read: () => Promise<void> }) {
  const { current, offer, read } = props;
  const { card } = current;
  const [invoiceKey, setInvoiceKey] = useState("");
  const { send, saving, error, problem } = useStep({ ...props, onDone: props.onUpdate });
  const form = useId();
  async function buy(event: FormEvent) {
    event.preventDefault();
    const refused = await send("label", { priceCents: offer.priceCents, invoiceKey }, "Etiqueta pronta.");
    if (refused instanceof ApiError && refused.code === "price_changed") await read();
  }
  return (
    <form id={form} noValidate className="grid gap-3" onSubmit={(event) => void buy(event)}>
      {card.invoiceIssued && (
        <TextField
          label="Chave da nota fiscal"
          hint="São 44 números. Eles vão impressos na etiqueta."
          inputMode="numeric"
          autoComplete="off"
          value={invoiceKey}
          onValue={setInvoiceKey}
          problem={problem("invoiceKey")}
        />
      )}
      <SaveError error={error} />
      <MainButton type="submit" form={form} disabled={saving}>
        {saving ? (
          "Comprando…"
        ) : (
          <span>
            Comprar etiqueta<span className="lg:hidden">,</span>
            <span className="max-lg:hidden"> por</span> {formatPrice(offer.priceCents)}
          </span>
        )}
      </MainButton>
    </form>
  );
}

function ReadyLabel(props: PanelProps) {
  const { card, shipment } = props.current;
  const { save, saving, error } = useSave();
  async function print() {
    // Opened by the click itself, because browsers block a tab that opens later.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const file = await save(() => api.get<{ url: string | null }>(`/admin/orders/${card.number}/label/file`));
    if (file?.url && tab) tab.location.href = file.url;
    else tab?.close();
  }
  return (
    <>
      <SaveError error={error} />
      {shipment?.provider === "simulated" ? (
        <Hint>Esta etiqueta é uma simulação: não há nada para imprimir nem para postar.</Hint>
      ) : (
        <MainButton onClick={() => void print()} disabled={saving}>
          Imprimir etiqueta
        </MainButton>
      )}
      <Unlabel {...props} />
    </>
  );
}

function Unlabel(props: PanelProps) {
  const [asking, setAsking] = useState(false);
  const { send, saving, error } = useStep({ ...props, onDone: props.onUpdate });
  if (!asking) {
    return (
      <Button type="button" variant="ghost" className="justify-self-start text-muted-foreground" onClick={() => setAsking(true)}>
        Cancelar a etiqueta
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Cancelar a etiqueta?" className="grid gap-3 rounded-[10px] border p-3">
      <Hint>O valor volta para o saldo do Melhor Envio, e você pode comprar outra quando ele confirmar.</Hint>
      <SaveError error={error} />
      <Others>
        <Button type="button" variant="outline" onClick={() => setAsking(false)}>
          Não
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => void send("label/cancel", {}, "Cancelamento da etiqueta pedido.")}>
          Sim, cancelar a etiqueta
        </Button>
      </Others>
    </div>
  );
}

/** Records a parcel that someone posted, or corrects what was written about it. */
function ByHand({ despite, ...props }: PanelProps & { despite?: boolean }) {
  const { order, shipment } = props.current;
  const [form, setForm] = useState<SentForm>({
    carrier: shipment?.service || order.shipping.name,
    // A label being canceled is not how it goes.
    tracking: shipment?.canceling ? "" : (shipment?.tracking ?? ""),
  });
  const { send, saving, error, problem } = useStep(props);
  const hasLabel = (shipment?.status === "buying" || shipment?.status === "ready") && !shipment.canceling;
  const id = useId();
  return (
    <form
      id={id}
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send("sent", despite ? { ...form, despite } : form, "Envio registrado.");
      }}
    >
      {hasLabel && (
        <Hint>Este pedido já tem uma etiqueta. Se o pacote não vai com ela, cancele a etiqueta antes, para receber o valor de volta.</Hint>
      )}
      <TextField label="Transportadora" value={form.carrier} onValue={(carrier) => setForm({ ...form, carrier })} problem={problem("carrier")} />
      <TextField
        label="Código de rastreio"
        hint="Se ainda não tem o código, deixe vazio e complete depois."
        autoComplete="off"
        autoCapitalize="characters"
        value={form.tracking}
        onValue={(tracking) => setForm({ ...form, tracking })}
        problem={problem("tracking")}
      />
      <Hint>O cliente recebe um email com a transportadora e o código.</Hint>
      <SaveError error={error} />
      <MainButton type="submit" form={id} disabled={saving}>
        {saving ? "Salvando…" : order.stage === "sent" ? "Salvar envio" : "Marcar como enviado"}
      </MainButton>
    </form>
  );
}

const Correct = (props: PanelProps) => (
  <Box title="Corrigir o envio">
    <ByHand {...props} />
    <Back onBack={props.onBack} />
  </Box>
);

const Collect = (props: PanelProps) => (
  <Confirm
    {...props}
    title={props.onBack ? "O cliente já retirou?" : `esperar a retirada${until(props.current.card.dueDay)}`}
    isNext={!props.onBack}
    text="Quando o cliente buscar, marque aqui. Ele recebe um email, e o prazo de 7 dias para desistir da compra conta a partir de hoje."
    confirm="Já retirou"
    step="delivered"
    body={{ delivered: true }}
    done="Pedido retirado."
  >
    <Invoice {...props} />
  </Confirm>
);

const Delivered = (props: PanelProps) => (
  <Confirm
    {...props}
    title="O pedido chegou ao cliente?"
    text="O cliente recebe um email, e o prazo de 7 dias para desistir da compra conta a partir de hoje."
    confirm="Sim, já chegou"
    step="delivered"
    body={{ delivered: true }}
    done="Pedido entregue."
  />
);

const Undelivered = (props: PanelProps) => (
  <Confirm
    {...props}
    title={props.current.card.pickup ? "Desfazer a retirada?" : "Desfazer a entrega?"}
    text="A data sai da página do cliente. O email que ele já recebeu não volta."
    confirm="Sim, desfazer"
    step="delivered"
    body={{ delivered: false }}
    done={props.current.card.pickup ? "Retirada desfeita." : "Entrega desfeita."}
  />
);

const Returned = (props: PanelProps) => (
  <Confirm
    {...props}
    title="O pacote voltou para vocês?"
    text={
      props.current.card.askedAt
        ? "O pedido continua em cancelamento até você decidir. Conte as velas."
        : `O pedido volta para “${columnNames.preparing}”, e você pode enviar de novo.`
    }
    confirm="Sim, voltou"
    step="returned"
    done="Volta registrada."
  />
);

function Track(props: PanelProps) {
  const { shipment, order } = props.current;
  const isFollowed = shipment !== null && !shipment.byHand;
  return (
    <Box title={isFollowed ? "o pacote está a caminho" : "confirmar quando chegar"} now>
      <Parcel {...props} />
      <Hint>
        {isFollowed
          ? "A entrega é marcada sozinha, e o cliente é avisado."
          : "Este envio não é acompanhado daqui. Quando o cliente receber, marque aqui."}
      </Hint>
      {!isFollowed && (
        <MainButton onClick={() => props.open("delivered")}>Já chegou</MainButton>
      )}
      <Others>
        {isFollowed && (
          <Button variant="outline" onClick={() => props.open("delivered")}>
            Já chegou
          </Button>
        )}
        <Button variant="outline" onClick={() => props.open("returned")}>
          O pacote voltou
        </Button>
        <Button variant="outline" onClick={() => props.open("correct")}>
          Corrigir o envio
        </Button>
      </Others>
      {order.tracking?.url && (
        <a href={order.tracking.url} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4">
          Ver o rastreio
        </a>
      )}
    </Box>
  );
}

function Parcel({ current: { shipment } }: PanelProps) {
  if (!shipment) return null;
  return (
    <p className="text-[14.5px] break-words">
      {shipment.service}
      <span className="block text-muted-foreground">{shipment.tracking || "Ainda sem código de rastreio"}</span>
    </p>
  );
}

function Solve(props: PanelProps) {
  const { card } = props.current;
  return (
    <Box title="falar com o cliente" now>
      <Hint>A transportadora não conseguiu entregar. Combine com o cliente, e marque o que aconteceu com o pacote.</Hint>
      <Parcel {...props} />
      <MainButton onClick={() => props.open("returned")}>O pacote voltou</MainButton>
      <Others>
        <TalkButton card={card} label="Escrever" className="flex-1" />
        <Button variant="outline" onClick={() => props.open("delivered")}>
          Já chegou
        </Button>
      </Others>
    </Box>
  );
}

function Done(props: PanelProps) {
  const { card, order } = props.current;
  const day = order.withdrawUntil;
  return (
    <Box title={card.pickup ? "Pedido retirado" : "Pedido entregue"}>
      <Parcel {...props} />
      <Hint>{day ? `O cliente ainda pode desistir pela lei até ${shortDay(day)}.` : "Nada falta fazer."}</Hint>
      <Invoice {...props} />
      <Others>
        <Button variant="outline" onClick={() => props.open("undelivered")}>
          {card.pickup ? "Desfazer a retirada" : "Desfazer a entrega"}
        </Button>
      </Others>
    </Box>
  );
}

const keptText = ({ current }: PanelProps) => {
  const { stage } = current.card;
  const back = stage === "paid" ? "paid" : stage === "preparing" ? "preparing" : stage === "delivered" ? "done" : "sent";
  return `O cartão volta para “${columnNames[back]}”, e o cliente recebe um email.`;
};

function Decide(props: PanelProps) {
  const { current, now } = props;
  const { card } = current;
  const [choice, setChoice] = useState<"cancel" | "keep">("cancel");
  const { form, fields, button } = useRefund(current);
  const { send, saving, error, problem } = useStep(props);
  const name = useId();
  const id = useId();
  return (
    <>
      <Notice title={`O cliente pediu para cancelar ${card.askedAt ? whenDay(card.askedAt, now) : ""}`} bad>
        {card.wasSent
          ? "Combine a volta das velas com ele. Pela lei, volta tudo, com o frete, e logo."
          : "As velas ainda não saíram. Pela lei, volta tudo, com o frete."}
      </Notice>
      <form
        id={id}
        noValidate
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (choice === "keep") void send("kept", {}, "O pedido continua valendo.");
          else void send("cancel", form, "Pedido cancelado.");
        }}
      >
        <Choice name={name} checked={choice === "cancel"} onCheck={() => setChoice("cancel")} title="Cancelar e devolver" detail="Escolha quem paga cada frete." />
        {choice === "cancel" && fields(problem)}
        <Choice name={name} checked={choice === "keep"} onCheck={() => setChoice("keep")} title="O cliente vai ficar com o pedido" detail={keptText(props)} />
        <SaveError error={error} />
        <MainButton type="submit" form={id} variant={choice === "cancel" ? "destructive" : "default"} disabled={saving}>
          {saving ? "Salvando…" : choice === "cancel" ? button : "Manter o pedido"}
        </MainButton>
      </form>
      <OtherSteps {...props} />
    </>
  );
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format();

function Cancel(props: PanelProps) {
  const { card } = props.current;
  if (card.status !== "awaiting_payment") return <CancelPaid {...props} />;
  return (
    <Confirm
      {...props}
      title={`Cancelar o pedido ${card.number}?`}
      text="Nada foi cobrado, e as velas deixam de ficar reservadas. O cliente recebe um email."
      confirm="Cancelar pedido"
      step="cancel"
      body={{ stage: card.status }}
      done="Pedido cancelado."
      danger
    />
  );
}

function CancelPaid(props: PanelProps) {
  const [choice, setChoice] = useState<"asked" | "cancel">("asked");
  const [day, setDay] = useState(today);
  const { form, fields, button } = useRefund(props.current);
  const { send, saving, error, problem } = useStep(props);
  const name = useId();
  const id = useId();
  return (
    <form
      id={id}
      noValidate
      className="grid gap-3 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice === "asked") void send("gave-up", { day }, "Pedido em cancelamento.");
        else void send("cancel", form, "Pedido cancelado.");
      }}
    >
      <h3 className="text-[15px] font-semibold">Cancelamento</h3>
      <Choice
        name={name}
        checked={choice === "asked"}
        onCheck={() => setChoice("asked")}
        title="O cliente pediu, e ainda vou decidir"
        detail="Registra o pedido dele. Nada é cancelado nem devolvido agora."
      />
      {choice === "asked" && (
        <TextField
          label="Dia em que o cliente avisou"
          hint="Ele recebe um email confirmando."
          type="date"
          max={today()}
          value={day}
          onValue={setDay}
          problem={problem("day")}
        />
      )}
      <Choice name={name} checked={choice === "cancel"} onCheck={() => setChoice("cancel")} title="Cancelar agora e devolver" detail="Escolha quem paga cada frete." />
      {choice === "cancel" && fields(problem)}
      <SaveError error={error} />
      <MainButton type="submit" form={id} variant={choice === "cancel" ? "destructive" : "default"} disabled={saving}>
        {saving ? "Salvando…" : choice === "cancel" ? button : "Registrar o pedido do cliente"}
      </MainButton>
      <Back onBack={props.onBack} />
    </form>
  );
}

function RefundByHand(props: PanelProps) {
  const { order, card } = props.current;
  const isOutside = order.payment === "outside";
  return (
    <>
      <Confirm
        {...props}
        title={`Falta devolver ${formatPrice(card.refundCents ?? 0)}`}
        text={
          isOutside
            ? "O dinheiro foi recebido fora da loja, então a devolução também é com vocês. Devolva, e depois marque aqui. O cliente recebe um email com o valor."
            : "A loja não conseguiu confirmar e parou de pedir, para não devolver duas vezes. Veja no Mercado Pago quanto já voltou, devolva o que faltar por lá e marque aqui. O cliente recebe um email com o valor."
        }
        confirm={isOutside ? "Já devolvi o dinheiro" : "Já devolvi no Mercado Pago"}
        step="refunded"
        done="Devolução registrada."
      />
      <OtherSteps {...props} />
    </>
  );
}

function ParcelOut(props: PanelProps) {
  const { shipment } = props.current;
  if (shipment?.status === "buying" || shipment?.status === "ready") {
    return (
      <Box title="Não poste o pacote">
        <Hint>O pedido foi cancelado, e a etiqueta ainda está sendo cancelada no Melhor Envio. Isto se resolve sozinho.</Hint>
      </Box>
    );
  }
  return (
    <Confirm
      {...props}
      title="O pacote deste pedido cancelado já voltou?"
      text="Quando ele chegar, marque aqui e conte as velas no estoque."
      confirm="O pacote voltou"
      step="returned"
      done="Volta registrada."
    />
  );
}

function Over({ current: { card, order } }: PanelProps) {
  const text = card.refundLate
    ? "O Mercado Pago ainda não devolveu o dinheiro. A loja continua pedindo sozinha. Se demorar mais, confira a venda no Mercado Pago."
    : !order.refund
      ? "Nada foi cobrado."
      : order.refund.state === "done"
        ? `O cliente recebeu ${formatPrice(order.refund.cents)} de volta.`
        : `O cliente recebe ${formatPrice(order.refund.cents)} de volta. A loja pede ao Mercado Pago sozinha.`;
  return (
    <Box title={card.refundLate ? "A devolução está demorando" : "Pedido cancelado"}>
      <Hint>{text}</Hint>
    </Box>
  );
}

export const orderPanels: Record<OrderPanel, (props: PanelProps) => ReactNode> = {
  pay: Pay,
  expired: Expired,
  received: Received,
  prepare: Prepare,
  send: Send,
  collect: Collect,
  track: Track,
  correct: Correct,
  delivered: Delivered,
  returned: Returned,
  undelivered: Undelivered,
  solve: Solve,
  done: Done,
  decide: Decide,
  cancel: Cancel,
  refund: RefundByHand,
  parcel: ParcelOut,
  over: Over,
};
