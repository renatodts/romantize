import { formatPhone, formatPrice, keptCosts, paidWith, type TeamOrder } from "@romantize/core";
import type { ReactNode } from "react";
import { type Act, moveOf, type OrderPanel, type Panel, writePanelOf } from "./card-words";
import { Invoice, orderPanels } from "./order-panels";
import { orderMoments } from "./purchase-history";
import { Box, Customer, History, Notice, PurchaseFrame, SideBox, Values } from "./purchase-frame";
import { menuItems, moveItems } from "./purchase-menu";
import { saleProblems } from "./sale-words";
import { Button } from "./ui/button";
import { useActs } from "./use-acts";
import { useDialog } from "./use-dialog";

/** The steps that have the mark of the invoice among them. Every other one of a paid order shows it apart. */
const withInvoice: Panel[] = ["prepare", "send", "collect", "done"];

export function OrderDialog({ found }: { found: TeamOrder }) {
  const dialog = useDialog(`/admin/orders/${found.order.number}`, found);
  const { current, panel, channel, now, close, done, update, fail, open, back, reload } = dialog;
  const { card } = current;
  const { act: does, busy } = useActs(reload);
  const act = (name: Act) => does(card, name);
  const tools = { open, act };
  const Panel = orderPanels[panel as OrderPanel];
  const write = writePanelOf(card);
  const onWrite = panel === write ? undefined : () => open(write);
  const canCancel = card.askedAt === null && moveOf(card, "canceling").verdict !== "refused";

  return (
    <PurchaseFrame
      card={card}
      about={`Pedido ${card.number}`}
      isCrm={card.sale !== null}
      column={card.column}
      menu={menuItems(card, tools)}
      moves={card.askedAt || card.status === "canceled" || card.status === "expired" ? [] : moveItems(card, tools)}
      onWrite={onWrite}
      onClose={close}
      side={
        <>
          <Customer
            card={card}
            whatsapp={card.whatsapp && formatPhone(card.whatsapp)}
            email={card.email}
            cpf={current.cpf}
            address={card.address}
            onWrite={onWrite}
          />
          <History moments={orderMoments(current)} now={now} />
        </>
      }
      footer={
        canCancel &&
        panel !== "cancel" && (
          <Button variant="outline" className="ml-auto h-10 border-destructive bg-card text-destructive hover:text-destructive" onClick={() => open("cancel")}>
            Cancelamento…
          </Button>
        )
      }
    >
      <Notes current={current} act={act} busy={busy} />
      <Panel
        key={panel}
        current={current}
        now={now}
        onDone={done}
        onUpdate={update}
        onFail={fail}
        channel={channel}
        reload={reload}
        onReceived={() => {
          void reload();
          close();
        }}
        act={act}
        busy={busy}
        open={open}
        onBack={back}
      />
      {card.invoiceIssued !== null && !back && !withInvoice.includes(panel) && (
        <div className="grid gap-3">
          <Invoice current={current} onUpdate={update} onFail={fail} />
        </div>
      )}
      <OrderValues current={current} />
    </PurchaseFrame>
  );
}

function Notes({ current: { card }, act, busy }: { current: TeamOrder; act: (name: Act) => Promise<void>; busy: boolean }) {
  const isHere = card.stage === "paid" || card.stage === "preparing";
  return (
    <>
      {card.sale?.changed && (
        <Notice
          title="A venda mudou no CRM depois de paga"
          bad
          action={
            <Button variant="outline" size="sm" className="mt-1.5 h-11 border-input bg-card text-foreground lg:h-9" disabled={busy} onClick={() => void act("check")}>
              Já conferi
            </Button>
          }
        >
          {saleProblems.changed_after_order}
        </Notice>
      )}
      {card.stockShort && isHere && (
        <Notice title="Faltaram velas no estoque quando este pedido foi pago" bad>
          Confira se dá para produzir antes de prometer o prazo.
        </Notice>
      )}
    </>
  );
}

function OrderValues({ current: { card, order, paidAt } }: { current: TeamOrder }) {
  const { refund } = order;
  const lines: (readonly [string, ReactNode])[] = [
    ...order.items.map(({ name, size, quantity, priceCents }) => [`${quantity} × ${name}, ${size}`, formatPrice(priceCents * quantity)] as const),
    [card.pickup ? "Retirada em Florianópolis" : order.shipping.name, order.shippingCents ? formatPrice(order.shippingCents) : "Grátis"],
    ...(order.discountCents ? [["Desconto combinado", `− ${formatPrice(order.discountCents)}`] as const] : []),
    [
      !paidAt ? "Total" : order.payment === "outside" ? "Recebido fora da loja" : `Pago com ${paidWith(order)}`,
      <strong key="total">{formatPrice(order.totalCents)}</strong>,
    ],
    ...(refund
      ? [
          ...keptCosts(refund.kept).map(([name, cents]) => [`Descontado, ${name.toLowerCase()}`, formatPrice(cents)] as const),
          [refund.state === "done" ? "Devolvido" : "Devolvendo", formatPrice(refund.cents)] as const,
        ]
      : []),
  ];
  return <PurchaseValues lines={lines} total={formatPrice(order.totalCents)} items={card.items} />;
}

interface ValuesProps {
  lines: (readonly [string, ReactNode])[];
  total: string;
  items: { name: string; size: string; quantity: number }[];
  note?: string;
  side?: boolean;
}

/** Everything on a computer. On a phone, the candles and the total, which open to the rest. */
export function PurchaseValues({ lines, total, items, note, side }: ValuesProps) {
  const Wide = side ? SideBox : Box;
  return (
    <>
      <div className="max-lg:hidden">
        <Wide title="Velas e valores">
          <Values lines={lines} note={note} />
        </Wide>
      </div>
      <details className="group rounded-xl border bg-card p-4 text-[14.5px] lg:hidden">
        <summary className="flex cursor-pointer list-none justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 text-muted-foreground">
            {items.map(({ name, size, quantity }) => (
              <span key={`${name} ${size}`} className="block">
                {quantity} × {name}, {size}
              </span>
            ))}
          </span>
          <strong>{total}</strong>
        </summary>
        <div className="mt-3 grid gap-2.5 border-t pt-3">
          <Values lines={lines} note={note} />
        </div>
      </details>
    </>
  );
}
