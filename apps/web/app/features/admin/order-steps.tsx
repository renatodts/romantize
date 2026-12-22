import { formatPrice, type SentForm, type TeamOrder } from "@romantize/core";
import { Fragment, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { Ask } from "./ask";
import { CancelDialog } from "./cancel-dialog";
import { LabelDialog, PrintButton } from "./label-dialog";
import { type Act, Lines, Part } from "./order-page";
import { labelName, type Step, stepsOf } from "./order-words";
import { SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

interface StepsProps {
  current: TeamOrder;
  act: Act;
  /** Puts the order on the page as it is after a form of its own. */
  onChange: (after: TeamOrder) => void;
  saving: boolean;
}

export function OrderSteps({ current, act, onChange, saving }: StepsProps) {
  const { order, shipment } = current;
  const path = `/admin/orders/${order.number}`;
  const steps = stepsOf(current);
  const send = async (step: string, body: unknown, done: string) => {
    if (await act(() => api.post<TeamOrder>(`${path}/${step}`, body))) toast.success(done);
  };

  const buttons: Partial<Record<Step, ReactNode>> = {
    preparing: (
      <Button disabled={saving} onClick={() => send("preparing", {}, "Pedido em preparo.")}>
        Começar o preparo
      </Button>
    ),
    label: <LabelDialog current={current} onChange={onChange} />,
    print: <PrintButton current={current} />,
    unlabel: (
      <Ask
        button="Cancelar etiqueta"
        title="Cancelar a etiqueta?"
        text="O valor volta para o saldo do Melhor Envio, e você pode comprar outra quando ele confirmar."
        confirm="Sim, cancelar a etiqueta"
        disabled={saving}
        onConfirm={() => send("label/cancel", {}, "Cancelamento da etiqueta pedido.")}
      />
    ),
    sent: <SendDialog current={current} onChange={onChange} title="Marcar como enviado" />,
    correct: <SendDialog current={current} onChange={onChange} title="Corrigir o envio" />,
    delivered: (
      <Ask
        button={order.pickup ? "Marcar como retirado" : "Marcar como entregue"}
        title={order.pickup ? "O cliente já retirou o pedido?" : "O pedido foi entregue?"}
        text="O cliente recebe um email, e o prazo de 7 dias para desistir da compra conta a partir de hoje."
        confirm={order.pickup ? "Sim, foi retirado" : "Sim, foi entregue"}
        disabled={saving}
        onConfirm={() => send("delivered", { delivered: true }, order.pickup ? "Pedido retirado." : "Pedido entregue.")}
      />
    ),
    undelivered: (
      <Ask
        button={order.pickup ? "Ainda não foi retirado" : "Ainda não foi entregue"}
        title="Desfazer a entrega?"
        text="A data sai da página do cliente. O email que ele já recebeu não volta."
        confirm="Sim, desfazer"
        disabled={saving}
        onConfirm={() => send("delivered", { delivered: false }, "Entrega desfeita.")}
      />
    ),
    returned: (
      <Ask
        button="O pacote voltou"
        title="O pacote voltou para vocês?"
        text={
          order.status === "canceled"
            ? "O pedido sai de “Para cuidar”. Conte as velas e atualize o estoque."
            : "O pedido volta para o preparo, e você pode enviar de novo."
        }
        confirm="Sim, voltou"
        disabled={saving}
        onConfirm={() => send("returned", {}, "Volta registrada.")}
      />
    ),
    refunded: (
      <Ask
        button={order.payment === "outside" ? "Já devolvi o dinheiro" : "Já devolvi no Mercado Pago"}
        title={`O cliente já recebeu ${formatPrice(order.refund?.cents ?? 0)} de volta?`}
        text={
          order.payment === "outside"
            ? "Ele recebe um email com este valor, e o pedido sai de “Para cuidar”."
            : "Confira na venda, no Mercado Pago, o total que já voltou para o cliente. Ele recebe um email com este valor."
        }
        confirm="Sim, já devolvi"
        disabled={saving}
        onConfirm={() => send("refunded", {}, "Devolução registrada.")}
      />
    ),
    gaveUp: <GaveUpDialog current={current} onChange={onChange} />,
    kept: (
      <Ask
        button="O cliente vai ficar com o pedido"
        title="O cliente mudou de ideia?"
        text="O pedido deixa de estar em cancelamento, e o cliente recebe um email. Ele ainda pode pedir de novo nos próximos 7 dias."
        confirm="Sim, vai ficar"
        disabled={saving}
        onConfirm={() => send("kept", {}, "O pedido continua valendo.")}
      />
    ),
  };
  buttons.cancel =
    order.status === "paid" ? (
      <CancelDialog current={current} onChange={onChange} />
    ) : (
      <Ask
        button="Cancelar pedido"
        variant="destructive"
        title={`Cancelar o pedido ${order.number}?`}
        text="Nada foi cobrado, e as velas deixam de ficar reservadas. O cliente recebe um email."
        confirm="Sim, cancelar"
        disabled={saving}
        onConfirm={() => send("cancel", { stage: order.status }, "Pedido cancelado.")}
      />
    );
  const shown = steps.filter((step) => buttons[step]);
  if (shown.length === 0 && !shipment) return null;

  return (
    <Part title={order.pickup ? "Retirada" : "Preparo e envio"}>
      {shipment && (
        <Lines
          lines={[
            ["Transportadora", shipment.service],
            ["Código de rastreio", shipment.tracking || "Ainda sem código"],
            ...(shipment.provider === "manual" ? [] : [["Etiqueta", labelName(shipment)] as const]),
            ...(shipment.priceCents && shipment.provider !== "manual"
              ? [["Preço da etiqueta", formatPrice(shipment.priceCents)] as const]
              : []),
          ]}
        />
      )}
      {shipment?.problem && (
        <p className="border-l-2 pl-3 text-sm">
          {shipment.provider === "melhor-envio" ? "Melhor Envio: " : ""}
          {shipment.problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-3">
        {shown.map((step) => (
          <Fragment key={step}>{buttons[step]}</Fragment>
        ))}
      </div>
    </Part>
  );
}

/** For a customer who asked by email or WhatsApp, and not on the site. */
function GaveUpDialog({ current, onChange }: Pick<StepsProps, "current" | "onChange">) {
  const [open, setOpen] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format();
  const [day, setDay] = useState(today);
  const { save, saving, error, problem } = useSave();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">O cliente pediu para cancelar</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>O cliente pediu para cancelar?</DialogTitle>
          <DialogDescription>
            Registre aqui um pedido que chegou por email ou WhatsApp. O pedido fica “Em cancelamento” e o cliente recebe
            um email confirmando. O dinheiro só volta quando vocês cancelarem o pedido.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={async (event) => {
            event.preventDefault();
            const after = await save(() => api.post<TeamOrder>(`/admin/orders/${current.order.number}/gave-up`, { day }));
            if (!after) return;
            toast.success("Pedido em cancelamento.");
            setOpen(false);
            onChange(after);
          }}
        >
          <TextField
            label="Dia em que o cliente avisou"
            type="date"
            max={today}
            value={day}
            onValue={setDay}
            problem={problem("day")}
          />
          <SaveError error={error} />
          <Button type="submit" disabled={saving}>
            {saving ? "Salvando…" : "Registrar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type SendDialogProps = Pick<StepsProps, "current" | "onChange"> & { title: string };

function SendDialog({ current, onChange, title }: SendDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{title}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>O cliente recebe um email com a transportadora e o código de rastreio.</DialogDescription>
        </DialogHeader>
        <SendForm
          current={current}
          onSent={(after) => {
            onChange(after);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SendForm({ current: { order, shipment }, onSent }: { current: TeamOrder; onSent: (after: TeamOrder) => void }) {
  const [form, setForm] = useState<SentForm>({
    carrier: shipment?.service || order.shipping.name,
    // A label being canceled is not how it goes.
    tracking: shipment?.canceling ? "" : (shipment?.tracking ?? ""),
  });
  const { save, saving, error, problem } = useSave();
  const hasLabel = shipment?.status === "buying" || shipment?.status === "ready";

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const after = await save(() => api.post<TeamOrder>(`/admin/orders/${order.number}/sent`, form));
        if (!after) return;
        toast.success("Envio registrado.");
        onSent(after);
      }}
    >
      {hasLabel && (
        <p className="text-sm">
          Este pedido já tem uma etiqueta. Se o pacote não vai com ela, feche e cancele a etiqueta antes, para receber o
          valor de volta.
        </p>
      )}
      <TextField
        label="Transportadora"
        value={form.carrier}
        onValue={(carrier) => setForm({ ...form, carrier })}
        problem={problem("carrier")}
      />
      <TextField
        label="Código de rastreio"
        hint="Se ainda não tem o código, deixe vazio e complete depois. Se enviou sem a etiqueta daqui, apague o código dela."
        autoComplete="off"
        autoCapitalize="characters"
        value={form.tracking}
        onValue={(tracking) => setForm({ ...form, tracking })}
        problem={problem("tracking")}
      />
      <SaveError error={error} />
      <Button type="submit" disabled={saving}>
        {saving ? "Salvando…" : "Salvar envio"}
      </Button>
    </form>
  );
}
