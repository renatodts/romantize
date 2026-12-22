import { formatPrice, keptCosts, paidWith, type TeamOrder, whatsappUrl } from "@romantize/core";
import { ArrowLeft } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "./api";
import { OrderSteps } from "./order-steps";
import { Marks } from "./orders-page";
import { formatDate, Page } from "./page";
import { SaveError, useSave } from "./save";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Label } from "./ui/label";
import { Switch } from "./ui/switch";
import { describeChange } from "./words";

/** Sends a step, and leaves on the page the order as it is after it, or as it is now if it was refused. */
export type Act = (send: () => Promise<TeamOrder>) => Promise<TeamOrder | undefined>;

export function OrderPage({ found }: { found: TeamOrder }) {
  const [current, setCurrent] = useState(found);
  const { save, saving, error } = useSave();
  const { order, history } = current;
  const path = `/admin/orders/${order.number}`;

  const act: Act = async (send) => {
    const after = await save(send);
    const now = after ?? (await api.get<TeamOrder>(path).catch(() => undefined));
    if (now) setCurrent(now);
    return after;
  };

  return (
    <Page
      title={`Pedido ${order.number}`}
      description={
        <>
          Feito em {formatDate(current.createdAt)}
          {current.paidAt && `, pago em ${formatDate(current.paidAt)}`}
          {current.deliveredAt && `, ${order.pickup ? "retirado" : "entregue"} em ${formatDate(current.deliveredAt)}`}.
        </>
      }
      action={<BackLink />}
    >
      <Marks order={{ ...current, ...order, gaveUp: order.withdrawalAskedAt !== null }} />
      <Notes current={current} />
      <SaveError error={error} />
      <OrderSteps current={current} act={act} onChange={setCurrent} saving={saving} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Part title="Velas e valores">
          <Lines
            lines={[
              ...order.items.map(
                ({ name, size, quantity, priceCents }) =>
                  [`${quantity} × ${name}, ${size}`, formatPrice(priceCents * quantity)] as const,
              ),
              [
                order.pickup ? "Retirada em Florianópolis" : `Entrega por ${order.shipping.name}`,
                order.pickup ? "Grátis" : formatPrice(order.shippingCents),
              ],
              ...(order.discountCents ? [["Desconto combinado", `− ${formatPrice(order.discountCents)}`] as const] : []),
              ["Total", <strong key="total">{formatPrice(order.totalCents)}</strong>],
              ...(current.paidAt ? [["Pago com", order.payment === "outside" ? "Recebido fora da loja" : paidWith(order)] as const] : []),
              ...(order.refund
                ? [
                    ...keptCosts(order.refund.kept).map(([name, cents]) => [`Descontado, ${name.toLowerCase()}`, formatPrice(cents)] as const),
                    [order.refund.state === "done" ? "Devolvido" : "Devolvendo", formatPrice(order.refund.cents)] as const,
                  ]
                : []),
            ]}
          />
        </Part>
        <Part title="Cliente">
          <Lines
            lines={[
              ["Nome", order.name],
              [
                "WhatsApp",
                <a
                  key="whatsapp"
                  className="underline underline-offset-4"
                  href={whatsappUrl(current.whatsapp.replace(/\D/g, ""), `Olá, ${order.name.split(" ")[0]}! Sobre o seu pedido ${order.number} na Romantize:`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {current.whatsapp}
                </a>,
              ],
              ["Email", order.email],
              ["CPF", current.cpf],
              ...(order.pickup
                ? []
                : [
                    [
                      "Endereço",
                      <address key="address" className="not-italic">
                        {order.address.map((line) => (
                          <span key={line} className="block">
                            {line}
                          </span>
                        ))}
                      </address>,
                    ] as const,
                  ]),
            ]}
          />
        </Part>
        {current.invoiceIssued !== null && (
          <Part title="Nota fiscal">
            <div className="flex items-center gap-3">
              <Switch
                id="invoice"
                checked={current.invoiceIssued}
                disabled={saving}
                onCheckedChange={(issued) => act(() => api.post(`${path}/invoice`, { issued }))}
              />
              <Label htmlFor="invoice">Nota emitida</Label>
            </div>
          </Part>
        )}
        <Part title="Histórico">
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">A equipe ainda não mexeu neste pedido.</p>
          ) : (
            <ul className="divide-y text-sm">
              {history.map((entry) => (
                <li key={`${entry.at} ${entry.changes[0]?.field}`} className="flex flex-wrap justify-between gap-x-3 py-2">
                  <span className="min-w-0 break-words">
                    {entry.changes.map((change) => describeChange(change, "order")).join(", ")}
                  </span>
                  <span className="text-muted-foreground">
                    {entry.by}, {formatDate(entry.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Part>
      </div>
    </Page>
  );
}

function BackLink() {
  const navigate = useNavigate();
  return (
    <Link
      to="/admin/pedidos"
      className="flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
      onClick={(event) => {
        // Goes back to the same list, search and all, when the order was opened from it.
        if (window.history.state?.idx > 0) {
          event.preventDefault();
          void navigate(-1);
        }
      }}
    >
      <ArrowLeft className="size-4" /> Voltar
    </Link>
  );
}

function Notes({ current: { order, stockShort, parcelOut, wasSent, shipment, refundByHand } }: { current: TeamOrder }) {
  const notes: [title: string, text: string][] = [];
  if (order.withdrawalAskedAt) {
    notes.push([
      `Em cancelamento: o cliente pediu em ${formatDate(order.withdrawalAskedAt)}`,
      wasSent
        ? "Combine a volta das velas pelo WhatsApp. O dinheiro volta quando você cancelar o pedido, e a lei pede que seja logo."
        : "As velas ainda não saíram: não envie este pedido. O dinheiro volta quando você cancelar o pedido, e a lei pede que seja logo.",
    ]);
  }
  if (refundByHand && order.refund) {
    notes.push([
      `Falta confirmar a devolução de ${formatPrice(order.refund.cents)}`,
      order.payment === "outside"
        ? "O dinheiro foi recebido fora da loja, então a devolução também é com vocês. Devolva, e depois marque aqui."
        : "A loja não conseguiu confirmar e parou de pedir, para não devolver duas vezes. Veja no Mercado Pago quanto já voltou, devolva o que faltar por lá e marque aqui.",
    ]);
  }
  if (order.stage === "undelivered") {
    notes.push(["A transportadora não conseguiu entregar", "Fale com o cliente. Quando o pacote voltar, marque aqui para enviar de novo."]);
  }
  if (parcelOut) {
    notes.push(
      shipment?.status === "buying" || shipment?.status === "ready"
        ? ["A etiqueta deste pedido ainda está sendo cancelada", "Não poste o pacote."]
        : ["O pacote deste pedido cancelado não voltou", "Quando ele chegar, marque aqui e conte as velas no estoque."],
    );
  }
  if (stockShort) {
    notes.push(["Faltaram velas no estoque quando este pedido foi pago", "Confira se dá para produzir antes de prometer o prazo."]);
  }
  if (order.test) notes.push(["Pedido de teste", "Nada foi cobrado, e nada precisa ser enviado de verdade."]);
  return notes.map(([title, text]) => (
    <Alert key={title} role="note">
      <AlertTitle className="line-clamp-none">{title}</AlertTitle>
      <AlertDescription>
        <p>{text}</p>
      </AlertDescription>
    </Alert>
  ));
}

export function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function Lines({ lines }: { lines: (readonly [string, ReactNode])[] }) {
  return (
    <dl className="divide-y text-sm">
      {lines.map(([name, value]) => (
        <div key={name} className="flex flex-wrap justify-between gap-x-4 py-2">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="min-w-0 text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
