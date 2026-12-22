import { type AskedSale, type BoardSale, formatPhone, formatPrice, type TeamSaleDetail } from "@romantize/core";
import { Pencil, UserPen } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { contactText, moveOf, othersOf, type SalePanel, writePanelOf } from "./card-words";
import { PurchaseValues } from "./order-dialog";
import { saleMoments } from "./purchase-history";
import { requestLine, whyRefused } from "./new-sale-words";
import { Box, Customer, Hint, History, MainButton, MainPlace, Notice, PurchaseFrame } from "./purchase-frame";
import { menuItems } from "./purchase-menu";
import { saleProblems, saleTotal } from "./sale-words";
import { SaveError, useSave } from "./save";
import { copyText, TalkButton } from "./send-button";
import { Button } from "./ui/button";
import { useDialog } from "./use-dialog";
import { useEdit } from "./use-open";
import { WriteBox } from "./write-box";

type Dialog = ReturnType<typeof useDialog<TeamSaleDetail>>;

export function SaleDialog({ found }: { found: TeamSaleDetail }) {
  const dialog = useDialog(`/admin/sales/${found.card.id}`, found);
  const { current, panel, now, close, open } = dialog;
  const { card } = current;
  const Panel = panels[panel as SalePanel];
  const navigate = useNavigate();
  const { search } = useLocation();
  // Its customer completed it meanwhile, and the order is what goes on.
  useEffect(() => {
    if (card.order) void navigate({ pathname: `/admin/pedidos/${card.order}`, search }, { replace: true, state: { fromBoard: true } });
  }, [card.order, navigate, search]);
  const edits = useEdit();
  const edit = () => edits(card);
  const write = writePanelOf(card);
  const onWrite = panel === write || panel === "same" ? undefined : () => open(write);
  const isWaiting = card.state === "waiting" && !card.erased;
  const day = new Date(card.linkUntil).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

  return (
    <PurchaseFrame
      card={card}
      about="Venda do CRM"
      column={card.state === "canceled" ? null : "customer"}
      menu={menuItems(card, { open, act: () => {}, edit })}
      moves={[]}
      onWrite={onWrite}
      onClose={close}
      side={
        <>
          <Customer card={card} whatsapp={card.whatsapp && formatPhone(card.whatsapp)} email={card.email} onWrite={panel === "resolve" ? undefined : onWrite} />
          <PurchaseValues
            side
            items={card.items}
            total={formatPrice(saleTotal(card))}
            lines={[
              ...card.items.map(
                ({ name, size, quantity, priceCents }) => [`${quantity} × ${name}, ${size}`, formatPrice(priceCents * quantity)] as const,
              ),
              ...(card.discountCents ? [["Desconto combinado", `− ${formatPrice(card.discountCents)}`] as const] : []),
              ["Frete combinado", card.shippingCents === null ? "O cliente escolhe" : card.shippingCents ? formatPrice(card.shippingCents) : "Grátis"],
              ["Total", <strong key="total">{formatPrice(saleTotal(card))}</strong>],
            ]}
            note={isWaiting && !card.received ? (card.problem === "link_expired" ? `O link venceu em ${day}.` : `O link vale até ${day}.`) : undefined}
          />
          <History moments={saleMoments(current)} now={now} />
        </>
      }
      footer={
        isWaiting && (
          <>
            <Button asChild variant="outline" className="h-10 gap-[7px] border-input bg-card px-[11px]! tracking-[-0.01em]">
              <a href={card.link} target="_blank" rel="noreferrer">
                <UserPen className="size-[18px]" /> Preencher pelo cliente
              </a>
            </Button>
            {card.can.edit && (
              <Button variant="outline" className="h-10 gap-[7px] border-input bg-card px-[11px]! tracking-[-0.01em]" onClick={edit}>
                <Pencil className="size-[18px]" /> Editar venda
              </Button>
            )}
            {card.can.lose && panel !== "lose" && (
              <Button variant="outline" className="ml-auto h-10 px-[11px] tracking-[-0.01em] border-destructive bg-card text-destructive hover:text-destructive" onClick={() => open("lose")}>
                O cliente desistiu…
              </Button>
            )}
          </>
        )
      }
    >
      <Panel key={panel} {...dialog} />
    </PurchaseFrame>
  );
}

const Write = ({ current, now, channel, done, update, fail, reload }: Dialog) => (
  <WriteBox current={current} now={now} channel={channel} onDone={done} onUpdate={update} onFail={fail} reload={reload} />
);

function Talk(dialog: Dialog) {
  return (
    <Box title="Escrever para o cliente">
      <Write {...dialog} />
      {dialog.back && (
        <Button variant="ghost" className="justify-self-start" onClick={dialog.back}>
          Voltar
        </Button>
      )}
    </Box>
  );
}

function Complete(dialog: Dialog) {
  const { card } = dialog.current;
  return (
    <>
      {card.completes && (
        <Notice title="O pedido pago está sendo criado">A loja espera o preço do frete. Se não der certo em uma hora, o link abaixo completa a venda.</Notice>
      )}
      <Box title={card.received ? "o cliente completa os dados" : "o cliente completa e paga"} now>
        {card.erased && <Hint>Os dados do cliente foram apagados a pedido dele, então a venda não pode mais ser completada.</Hint>}
        {!card.erased &&
          (contactText(card) ? (
            <Write {...dialog} />
          ) : (
            <>
              <Hint>A venda veio sem WhatsApp e sem email. Mande o link do seu jeito, ou complete o contato no CRM.</Hint>
              <MainButton onClick={() => void copyText(card.link, "Link copiado.")}>Copiar o link</MainButton>
            </>
          ))}
      </Box>
      <AskReceived card={card} open={dialog.open} />
    </>
  );
}

/** Where the team says that the money came another way, while the sale is still open. */
function AskReceived({ card, open }: { card: BoardSale; open: Dialog["open"] }) {
  if (moveOf(card, "paid").panel !== "received") return null;
  return (
    <Box title="O dinheiro já entrou por fora?">
      <Hint>O pedido nasce pago quando os dados forem completados.</Hint>
      <Button variant="outline" className="border-input bg-card" onClick={() => open("received")}>
        Já recebi {formatPrice(saleTotal(card))}
      </Button>
    </Box>
  );
}

/** Marks something about the money of a sale, after asking. */
function Mark({ dialog, step, title, text, button, words }: { dialog: Dialog; step: "received" | "returned"; title: string; text: ReactNode; button: string; words: string }) {
  const { current, done, fail, back } = dialog;
  const { save, saving, error } = useSave();
  async function mark() {
    let refused: unknown;
    const after = await save(() =>
      api.post<TeamSaleDetail>(`/admin/sales/${current.card.id}/${step}`, {}).catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (!after) return fail(refused);
    toast.success(words);
    done(after);
  }
  return (
    <Box title={title}>
      <Hint>{text}</Hint>
      <SaveError error={error} />
      <MainButton disabled={saving} onClick={() => void mark()}>
        {saving ? "Salvando…" : button}
      </MainButton>
      {back && (
        <Button variant="ghost" className="justify-self-start" onClick={back}>
          Voltar
        </Button>
      )}
    </Box>
  );
}

const Received = (dialog: Dialog) => (
  <Mark
    dialog={dialog}
    step="received"
    title="O dinheiro já entrou?"
    text="Quando o link for completado, o pedido já nasce pago, sem cobrar nada. Use só se o dinheiro chegou por fora do site."
    button={`Já recebi ${formatPrice(saleTotal(dialog.current.card))}`}
    words="Pagamento registrado."
  />
);

const Refund = (dialog: Dialog) => (
  <Mark
    dialog={dialog}
    step="returned"
    title={`Falta devolver ${formatPrice(saleTotal(dialog.current.card))}`}
    text="O dinheiro foi recebido, e a venda foi perdida no CRM. A devolução é feita por vocês: devolva, e depois marque aqui."
    button="Já devolvi o dinheiro"
    words="Devolução registrada."
  />
);

function Resolve({ current: { card }, open }: Dialog) {
  return (
    <>
      <Box title="resolver a venda" now>
        <Hint>{card.problem && saleProblems[card.problem]}</Hint>
        <MainPlace>
          <TalkButton card={card} onWrite={() => open("message")} label={`Escrever para ${contactText(card)}`} className="h-11 min-w-0 flex-1 lg:h-[42px]" />
        </MainPlace>
      </Box>
      <AskReceived card={card} open={open} />
    </>
  );
}

const Back = ({ back }: { back: Dialog["back"] }) =>
  back && (
    <Button variant="ghost" className="justify-self-start" onClick={back}>
      Voltar
    </Button>
  );

/** The CRM has somebody else in the sale, and nothing goes to them before the team says who it is. */
function Same({ current: { card }, done, fail }: Dialog) {
  const { save, saving, error } = useSave();
  if (!card.typed) return null;
  const who = ({ name, whatsapp, email }: { name: string; whatsapp: string; email: string }) =>
    [name || "sem nome", whatsapp && formatPhone(whatsapp), email].filter(Boolean).join(", ");
  async function tell(same: boolean) {
    let refused: unknown;
    const after = await save(() =>
      api.post<TeamSaleDetail>(`/admin/sales/${card.id}/same`, { same }).catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (!after) return fail(refused);
    toast.success(same ? "Os dados que você digitou estão na venda." : "Os dados que você digitou foram apagados.");
    done(after);
  }
  return (
    <Box title="O CRM tem outro contato">
      <Hint>
        Você digitou: <strong className="font-medium text-foreground">{who(card.typed)}</strong>.
      </Hint>
      <Hint>
        No CRM, a venda está com: <strong className="font-medium text-foreground">{who(card)}</strong>.
      </Hint>
      <Hint>
        O link não foi enviado, e o CPF e o endereço estão guardados. Eles só entram na venda se for a mesma pessoa.
        {card.received && " Com tudo preenchido, o pedido já nasce pago."}
      </Hint>
      <SaveError error={error} />
      <MainPlace>
        <Button className="h-11 min-w-0 flex-1 lg:h-[42px]" disabled={saving} onClick={() => void tell(true)}>
          É a mesma pessoa
        </Button>
      </MainPlace>
      <Button variant="outline" className="border-input bg-card" disabled={saving} onClick={() => void tell(false)}>
        É outra pessoa
      </Button>
    </Box>
  );
}

/** What was asked of the CRM about the sale, while it has no end or was refused. */
function Asked({ current: { card }, reload, fail, open }: Dialog) {
  const { save, saving, error } = useSave();
  const { request } = card;
  if (!request) return null;
  const { id, kind, state, inDoubt } = request;
  const { text, why } = requestLine(request);
  async function step(send: () => Promise<unknown>, done: string) {
    let refused: unknown;
    const after = await save(() =>
      send().catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (after === undefined) return fail(refused);
    toast.success(done);
    await reload();
  }
  const isWaiting = state === "asking";
  const maybe = kind === "lose" ? "O CRM pode já ter dado a venda como perdida." : "O CRM pode já ter mudado a venda.";
  const letGo = () => void step(() => api.delete(`/admin/sales/requests/${id}`), inDoubt ? `${maybe} Confira por lá.` : "Pronto. A venda continua como estava.");
  return (
    <Box title={text}>
      {isWaiting && <Hint>{kind === "lose" ? "A venda foi pedida como perdida" : "A mudança foi pedida"}, e o CRM ainda não respondeu. A loja pergunta de novo sozinha.</Hint>}
      {state === "told" && <Hint>O CRM já marcou a venda como perdida. O aviso dele chega em instantes, e ela sai do quadro.</Hint>}
      {why && <Hint>{why}</Hint>}
      {state !== "told" && inDoubt && <Hint>{maybe} Antes de deixar para lá, confira no CRM.</Hint>}
      <SaveError error={error} />
      {state === "refused" && inDoubt && (
        <MainButton disabled={saving} onClick={() => void step(() => api.post(`/admin/sales/requests/${id}/retry`), "A loja perguntou de novo ao CRM.")}>
          Tentar de novo
        </MainButton>
      )}
      {state === "refused" && !inDoubt && (
        <MainButton disabled={saving} onClick={letGo}>
          Entendi
        </MainButton>
      )}
      {(isWaiting || (state === "refused" && inDoubt)) && (
        <Button variant="outline" className="border-input bg-card" disabled={saving} onClick={letGo}>
          Deixar para lá
        </Button>
      )}
      {othersOf(card).includes("complete") && (
        <Button variant="ghost" className="justify-self-start" onClick={() => open("complete")}>
          Enviar o link
        </Button>
      )}
    </Box>
  );
}

/** The customer gave up. Only the CRM marks a sale as lost, and only there it is opened again. */
function Lose({ current: { card }, back, reload, fail, open, close }: Dialog) {
  const { save, saving, error } = useSave();
  const [refusal, setRefusal] = useState<string>();
  const id = useRef(crypto.randomUUID());
  async function lose() {
    setRefusal(undefined);
    let refused: unknown;
    const answer = await save(() =>
      api.post<AskedSale>(`/admin/sales/${card.id}/loss`, { id: id.current }).catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (!answer) return fail(refused);
    if (answer.state === "refused") {
      id.current = crypto.randomUUID();
      return setRefusal(whyRefused("lose", answer));
    }
    if (answer.state === "waiting") toast.warning("O CRM não respondeu ainda.", { description: "A loja pergunta de novo sozinha." });
    else toast.success("O CRM marcou a venda como perdida.");
    await reload();
    open(undefined);
    close();
  }
  return (
    <Box title="O cliente desistiu?">
      <Hint>O CRM marca a venda como perdida, e o link do cliente para de valer. Só por lá ela é aberta de novo.</Hint>
      {card.received && <Hint>O dinheiro desta venda já entrou: {formatPrice(saleTotal(card))}. Depois, ele precisa ser devolvido por vocês.</Hint>}
      {refusal && (
        <Notice title="O CRM não deu a venda como perdida" bad>
          {refusal}
        </Notice>
      )}
      <SaveError error={error} />
      <MainButton variant="destructive" disabled={saving} onClick={() => void lose()}>
        {saving ? "Avisando o CRM…" : "Marcar como perdida"}
      </MainButton>
      <Back back={back} />
    </Box>
  );
}

const Over = () => (
  <Box title="Venda perdida">
    <Hint>Ela foi dada como perdida no CRM. Se for ganha de novo por lá, volta para o quadro.</Hint>
  </Box>
);

const panels: Record<SalePanel, (dialog: Dialog) => ReactNode> = { same: Same, asked: Asked, lose: Lose, complete: Complete, message: Talk, received: Received, resolve: Resolve, refund: Refund, over: Over };
