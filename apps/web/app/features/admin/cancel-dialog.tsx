import { type CancelForm, formatDay, formatPrice, keptCosts, parsePrice, type Payer, refundOf, type TeamOrder } from "@romantize/core";
import { useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "./api";
import { Lines } from "./order-page";
import { formatDate } from "./page";
import { SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

interface CancelProps {
  current: TeamOrder;
  /** Puts the order on the page as it is after this. */
  onChange: (after: TeamOrder) => void;
}

/** Cancels a paid order and returns the money, all of it or without what the customer pays. */
export function CancelDialog({ current, onChange }: CancelProps) {
  const [open, setOpen] = useState(false);
  const isOutside = current.order.payment === "outside";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">{isOutside ? "Cancelar pedido" : "Cancelar e devolver o dinheiro"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cancelar o pedido {current.order.number}?</DialogTitle>
          <DialogDescription>
            O cliente recebe um email com o valor. Isso não pode ser desfeito.
            {isOutside &&
              " Este pagamento foi recebido fora da loja, então quem devolve são vocês. O pedido fica em “Para cuidar” até alguém marcar que devolveu."}
          </DialogDescription>
        </DialogHeader>
        <RefundForm
          current={current}
          onChange={(after) => {
            onChange(after);
            if (after.order.status !== "paid") setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function RefundForm({ current, onChange }: CancelProps) {
  const { order, wasSent, paidCents, shipment } = current;
  const { totalCents, shippingCents, withdrawUntil, withdrawalAskedAt } = order;
  const [shippingBy, setShippingBy] = useState<Payer>("store");
  const [returnBy, setReturnBy] = useState<Payer>("store");
  const [returnPrice, setReturnPrice] = useState("");
  const { save, saving, error, problem, clear } = useSave();

  const typed = returnBy === "customer" ? returnPrice.trim() : "";
  const returnCents = typed ? parsePrice(typed) : 0;
  const refund = refundOf(
    { totalCents, shippingCents, paidCents, wasSent },
    { shippingBy, returnBy, returnCents: returnCents ?? 0 },
  );
  // A price that cannot be read is told by the API, when it is sent.
  const amount = returnCents === null || refund.cents <= 0 ? null : refund.cents;
  const interest = paidCents - totalCents;
  const byCustomer = shippingBy === "customer" || returnBy === "customer";

  async function cancel() {
    let refused: unknown;
    const form: CancelForm = {
      stage: order.stage ?? order.status,
      shippingBy,
      returnBy,
      returnPrice: typed,
      refundCents: refund.cents,
    };
    const after = await save(async () => {
      try {
        return await api.post<TeamOrder>(`/admin/orders/${order.number}/cancel`, form);
      } catch (failure) {
        refused = failure;
        throw failure;
      }
    });
    if (after) {
      toast.success("Pedido cancelado.");
      return onChange(after);
    }
    if (refused instanceof ApiError && refused.code === "invalid") return;
    // What is shown here may be old, and the choices were made over it.
    const now = await api.get<TeamOrder>(`/admin/orders/${order.number}`).catch(() => undefined);
    if (now) onChange(now);
  }

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void cancel();
      }}
    >
      {shippingCents > 0 && (
        <PayerChoice name="Frete da entrega" detail={formatPrice(shippingCents)} value={shippingBy} onValue={setShippingBy} />
      )}
      {wasSent && <PayerChoice name="Frete da volta" value={returnBy} onValue={setReturnBy} />}
      {wasSent && returnBy === "customer" && (
        <TextField
          label="Quanto descontar pela volta"
          hint="Se o cliente já pagou o envio de volta por conta própria, deixe vazio."
          inputMode="decimal"
          autoComplete="off"
          placeholder="20,00"
          value={returnPrice}
          onValue={(price) => {
            clear();
            setReturnPrice(price);
          }}
          problem={problem("returnPrice")}
        />
      )}
      {byCustomer && (
        <p role="note" className="border-l-2 border-destructive pl-3 text-sm">
          {withdrawalAskedAt
            ? `O cliente pediu o cancelamento em ${formatDate(withdrawalAskedAt)}, dentro do prazo da lei. Ela manda devolver tudo, com o frete, e a volta é por conta da loja.`
            : withdrawUntil
            ? `Se o cliente avisou até ${formatDay(withdrawUntil)} que desistia, a lei manda devolver tudo, com o frete, e a volta é por conta da loja.`
            : "O prazo da lei para desistir ainda está aberto. Se foi o cliente que desistiu, a lei manda devolver tudo, com o frete, e a volta é por conta da loja."}
        </p>
      )}
      <Lines
        lines={[
          ["O cliente pagou", formatPrice(paidCents)],
          ...keptCosts(refund.kept).map(([name, cents]) => [name, `− ${formatPrice(cents)}`] as const),
          [
            "Volta para o cliente",
            <strong key="amount" role="status">
              {amount === null ? "Confira o desconto" : formatPrice(amount)}
            </strong>,
          ],
        ]}
      />
      <div className="grid gap-2 text-sm text-muted-foreground">
        {interest > 0 && (
          <p>
            Os juros do parcelamento, {formatPrice(interest)}, só voltam com certeza quando o valor todo é devolvido.
          </p>
        )}
        <p>
          {order.test
            ? "É um pedido de teste, então o estoque não muda."
            : wasSent
              ? "As velas já saíram, então não voltam ao estoque sozinhas. Conte quando chegarem."
              : "O que este pedido tirou do estoque volta para ele."}
        </p>
        {(shipment?.status === "buying" || shipment?.status === "ready") && <p>A etiqueta também é cancelada.</p>}
      </div>
      <SaveError error={error} />
      <Button type="submit" variant="destructive" disabled={saving}>
        {saving
          ? "Cancelando…"
          : order.payment === "outside"
            ? "Cancelar pedido"
            : amount === null
              ? "Cancelar e devolver"
              : `Cancelar e devolver ${formatPrice(amount)}`}
      </Button>
    </form>
  );
}

const payers: [Payer, string][] = [
  ["store", "A loja paga"],
  ["customer", "O cliente paga"],
];

interface PayerChoiceProps {
  name: string;
  detail?: string;
  value: Payer;
  onValue: (value: Payer) => void;
}

function PayerChoice({ name, detail, value, onValue }: PayerChoiceProps) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">
        {name}
        {detail && <span className="font-normal text-muted-foreground"> ({detail})</span>}
      </legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {payers.map(([payer, label]) => (
          <label key={payer} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              className="size-4 accent-primary"
              name={name}
              checked={value === payer}
              onChange={() => onValue(payer)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
