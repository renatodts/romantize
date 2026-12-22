import { type CancelForm, formatDay, formatPrice, keptCosts, parsePrice, type Payer, refundOf, type TeamOrder } from "@romantize/core";
import { useId, useState } from "react";
import { whenDay } from "./card-words";
import { Hint, Values } from "./purchase-frame";
import { TextField } from "./text-field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";

/** Who pays what in a paid order that is canceled, and how much goes back. */
export function useRefund({ order, wasSent, paidCents, shipment }: TeamOrder) {
  const { totalCents, shippingCents, withdrawUntil, withdrawalAskedAt } = order;
  const [shippingBy, setShippingBy] = useState<Payer>("store");
  const [returnBy, setReturnBy] = useState<Payer>("store");
  const [returnPrice, setReturnPrice] = useState("");

  const typed = wasSent && returnBy === "customer" ? returnPrice.trim() : "";
  const returnCents = typed ? parsePrice(typed) : 0;
  const refund = refundOf({ totalCents, shippingCents, paidCents, wasSent }, { shippingBy, returnBy, returnCents: returnCents ?? 0 });
  // A price that cannot be read is told by the API, when it is sent.
  const amount = returnCents === null || refund.cents <= 0 ? null : refund.cents;
  const interest = paidCents - totalCents;
  const isOutside = order.payment === "outside";

  const form: CancelForm = { stage: order.stage ?? order.status, shippingBy, returnBy, returnPrice: typed, refundCents: refund.cents };
  const button = isOutside ? "Cancelar pedido" : amount === null ? "Cancelar e devolver" : `Cancelar e devolver ${formatPrice(amount)}`;

  const fields = (problem: (field: string) => string | undefined) => (
    <div className="grid gap-3 text-[14.5px]">
      {shippingCents > 0 && (
        <PayerSelect name={`Frete da entrega, ${formatPrice(shippingCents)}`} value={shippingBy} onValue={setShippingBy} problem={problem("shippingBy")} />
      )}
      {wasSent && <PayerSelect name="Frete da volta" value={returnBy} onValue={setReturnBy} />}
      {wasSent && returnBy === "customer" && (
        <TextField
          label="Quanto descontar pela volta"
          hint="Se o cliente já pagou o envio de volta por conta própria, deixe vazio."
          inputMode="decimal"
          autoComplete="off"
          placeholder="20,00"
          value={returnPrice}
          onValue={setReturnPrice}
          problem={problem("returnPrice")}
        />
      )}
      {(shippingBy === "customer" || (wasSent && returnBy === "customer")) && (
        <p role="note" className="border-l-2 border-destructive pl-3 text-sm">
          {withdrawalAskedAt
            ? `O cliente pediu o cancelamento ${whenDay(withdrawalAskedAt, new Date())}, dentro do prazo da lei. Ela manda devolver tudo, com o frete, e a volta é por conta da loja.`
            : withdrawUntil
              ? `Se o cliente avisou até ${formatDay(withdrawUntil)} que desistia, a lei manda devolver tudo, com o frete, e a volta é por conta da loja.`
              : "O prazo da lei para desistir ainda está aberto. Se foi o cliente que desistiu, a lei manda devolver tudo, com o frete, e a volta é por conta da loja."}
        </p>
      )}
      <Values
        lines={[
          ...(paidCents === refund.cents ? [] : [["O cliente pagou", formatPrice(paidCents)] as const]),
          ...keptCosts(refund.kept).map(([name, cents]) => [name, `− ${formatPrice(cents)}`] as const),
          [
            "Volta para o cliente",
            <strong key="amount" role="status">
              {amount === null ? "Confira o desconto" : formatPrice(amount)}
            </strong>,
          ],
        ]}
      />
      {interest > 0 && <Hint>Os juros do parcelamento, {formatPrice(interest)}, só voltam com certeza quando o valor todo é devolvido.</Hint>}
      <Hint>
        {isOutside && "O pagamento foi recebido fora da loja, então quem devolve são vocês. "}
        {order.test
          ? "É um pedido de teste, então o estoque não muda."
          : wasSent
            ? "As velas já saíram, então não voltam ao estoque sozinhas. Conte quando chegarem."
            : "O que este pedido tirou do estoque volta para ele."}
        {(shipment?.status === "buying" || shipment?.status === "ready") && " A etiqueta também é cancelada."} O cliente recebe um email com
        o valor. Isso não pode ser desfeito.
      </Hint>
    </div>
  );
  return { form, fields, button };
}

const payers: [Payer, string][] = [
  ["store", "A loja paga"],
  ["customer", "O cliente paga"],
];

interface PayerProps {
  name: string;
  value: Payer;
  onValue: (value: Payer) => void;
  problem?: string;
}

function PayerSelect({ name, value, onValue, problem }: PayerProps) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <label htmlFor={id} className="text-muted-foreground">
        {name}
      </label>
      <NativeSelect id={id} className="border-transparent bg-transparent shadow-none" value={value} onChange={(event) => onValue(event.target.value === "customer" ? "customer" : "store")} aria-invalid={Boolean(problem)}>
        {payers.map(([payer, label]) => (
          <NativeSelectOption key={payer} value={payer}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {problem && <span className="w-full text-sm text-destructive">{problem}</span>}
    </div>
  );
}
