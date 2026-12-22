import { formatPrice, type LabelOffer, type TeamOrder } from "@romantize/core";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ApiError, api } from "./api";
import { Lines } from "./order-page";
import { SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./ui/dialog";

interface LabelProps {
  current: TeamOrder;
  onChange: (after: TeamOrder) => void;
}

export function LabelDialog({ current, onChange }: LabelProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{current.shipment ? "Continuar a etiqueta" : "Etiqueta"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Etiqueta de envio</DialogTitle>
          <DialogDescription>Nada é comprado antes de você confirmar.</DialogDescription>
        </DialogHeader>
        <LabelForm
          current={current}
          onChange={(after) => {
            onChange(after);
            if (after.shipment?.status !== "buying") setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function LabelForm({ current: { order, invoiceIssued }, onChange }: LabelProps) {
  const path = `/admin/orders/${order.number}`;
  const [offer, setOffer] = useState<LabelOffer>();
  const [invoiceKey, setInvoiceKey] = useState("");
  const asking = useSave();
  const { save, saving, error, problem } = useSave();

  const { save: ask } = asking;
  const read = useCallback(async () => {
    const found = await ask(() => api.get<LabelOffer>(`${path}/label`));
    if (found) setOffer(found);
  }, [ask, path]);
  useEffect(() => void read(), [read]);

  async function buy(event: FormEvent) {
    event.preventDefault();
    if (!offer) return;
    let refused: unknown;
    const after = await save(async () => {
      try {
        return await api.post<TeamOrder>(`${path}/label`, { priceCents: offer.priceCents, invoiceKey });
      } catch (failure) {
        refused = failure;
        throw failure;
      }
    });
    if (after) {
      toast.success("Etiqueta pronta.");
      return onChange(after);
    }
    if (refused instanceof ApiError && refused.code === "price_changed") await read();
    // It may have stopped half way, and the page then shows where.
    const now = await api.get<TeamOrder>(path).catch(() => undefined);
    if (now) onChange(now);
  }

  if (!offer) {
    return asking.error ? (
      <SaveError error={asking.error} />
    ) : (
      <p role="status" className="text-sm text-muted-foreground">
        Consultando o preço…
      </p>
    );
  }
  return (
    <form noValidate className="grid gap-5" onSubmit={buy}>
      <Lines
        lines={[
          ["Serviço", offer.service],
          ["Preço da etiqueta hoje", formatPrice(offer.priceCents)],
          ["O cliente pagou pelo envio", formatPrice(offer.paidCents)],
        ]}
      />
      {invoiceIssued ? (
        <TextField
          label="Chave da nota fiscal"
          hint="São 44 números. Eles vão impressos na etiqueta."
          inputMode="numeric"
          autoComplete="off"
          value={invoiceKey}
          onValue={setInvoiceKey}
          problem={problem("invoiceKey")}
        />
      ) : (
        <p className="text-sm">
          A nota não está marcada como emitida, então o pacote vai com uma declaração de conteúdo. Se já tem a nota,
          marque antes de comprar.
        </p>
      )}
      <SaveError error={error} />
      <Button type="submit" disabled={saving}>
        {saving ? "Comprando…" : "Comprar etiqueta"}
      </Button>
    </form>
  );
}

export function PrintButton({ current: { order, shipment } }: Pick<LabelProps, "current">) {
  const { save, saving, error } = useSave();
  if (shipment?.provider === "simulated") {
    return <p className="w-full text-sm">Esta etiqueta é uma simulação: não há nada para imprimir nem para postar.</p>;
  }

  async function print() {
    // Opened by the click itself, because browsers block a tab that opens later.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const file = await save(() => api.get<{ url: string | null }>(`/admin/orders/${order.number}/label/file`));
    if (file?.url && tab) tab.location.href = file.url;
    else tab?.close();
  }

  return (
    <>
      {error !== undefined && (
        <div className="w-full">
          <SaveError error={error} />
        </div>
      )}
      <Button onClick={print} disabled={saving}>
        Imprimir
      </Button>
    </>
  );
}
