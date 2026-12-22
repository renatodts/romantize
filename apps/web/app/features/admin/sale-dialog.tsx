import { type BoardSale, formatPhone, formatPrice, type TeamSaleDetail } from "@romantize/core";
import { UserPen } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { contactText, moveOf, type SalePanel, writePanelOf } from "./card-words";
import { PurchaseValues } from "./order-dialog";
import { saleMoments } from "./purchase-history";
import { Box, Customer, Hint, History, MainButton, MainPlace, PurchaseFrame } from "./purchase-frame";
import { menuItems } from "./purchase-menu";
import { saleProblems, saleTotal } from "./sale-words";
import { SaveError, useSave } from "./save";
import { copyText, TalkButton } from "./send-button";
import { Button } from "./ui/button";
import { useDialog } from "./use-dialog";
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
  const write = writePanelOf(card);
  const onWrite = panel === write ? undefined : () => open(write);
  const isWaiting = card.state === "waiting" && !card.erased;
  const day = new Date(card.linkUntil).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

  return (
    <PurchaseFrame
      card={card}
      about="Venda do CRM"
      column={card.state === "canceled" ? null : "customer"}
      menu={menuItems(card, { open, act: () => {} })}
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
          <Button asChild variant="outline" className="h-10 border-input bg-card">
            <a href={card.link} target="_blank" rel="noreferrer">
              <UserPen /> Preencher pelo cliente
            </a>
          </Button>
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

const Over = () => (
  <Box title="Venda perdida">
    <Hint>Ela foi dada como perdida no CRM. Se for ganha de novo por lá, volta para o quadro.</Hint>
  </Box>
);

const panels: Record<SalePanel, (dialog: Dialog) => ReactNode> = { complete: Complete, message: Talk, received: Received, resolve: Resolve, refund: Refund, over: Over };
