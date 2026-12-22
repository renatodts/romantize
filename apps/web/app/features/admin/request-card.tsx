import { formatPhone, formatPrice, type RequestCard as Request, saleTotal } from "@romantize/core";
import { Clock, Ellipsis, Mail, Phone, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { toast } from "sonner";
import { api } from "./api";
import { CardMenu } from "./card-menu";
import { columnNames } from "./card-words";
import { requestLine, requestSteps } from "./new-sale-words";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import type { OpenedBy } from "./use-dialog";
import { errorMessage } from "./words";

interface RequestProps {
  card: Request;
  /** Whether the CRM is asked for sales now. */
  asks: boolean;
  onDone: () => Promise<void>;
  /** In a line of the list. */
  wide?: boolean;
}

/** A purchase made here that the CRM did not confirm. It is no sale yet, so it only waits, or is corrected or let go. */
export function RequestCard({ card, asks, onDone, wide }: RequestProps) {
  const { id, name, whatsapp, email, items, discountCents, shippingCents, test, request } = card;
  const { search } = useLocation();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const { text, why, bad } = requestLine(request);
  const can = requestSteps(card, asks);
  const title = name || "Cliente sem nome";
  const Contact = whatsapp ? Phone : Mail;
  const Icon = bad ? TriangleAlert : Clock;

  async function step(send: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await send();
      toast.success(done);
    } catch (error) {
      toast.error(errorMessage(error));
    }
    await onDone();
    setBusy(false);
  }
  const letGo = () => void step(() => api.delete(`/admin/sales/requests/${id}`), "O pedido saiu do quadro.");
  const main = "h-11 min-w-0 flex-1 px-1 lg:h-[34px] lg:text-[13.5px]";
  const hasButtons = can.correct || can.retry || can.letGo;

  return (
    <article
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)] gap-[5px] rounded-[10px] border bg-card p-3.5 text-[15px] shadow-xs lg:p-2.5 lg:text-sm lg:leading-[1.4]",
        wide && "gap-x-4 gap-y-1.5 lg:grid-cols-[1.3fr_1.4fr_1.4fr_15rem] lg:items-center lg:px-4",
        bad ? "border-l-4 border-l-destructive" : "border-dashed",
      )}
    >
      <div className="grid min-w-0 gap-[5px]">
        <h3 className="flex items-baseline gap-1.5 text-base font-semibold lg:text-[15px]">
          <span className="min-w-0 truncate">{title}</span>
          <span className={cn("ml-auto shrink-0 text-[13px] font-medium text-muted-foreground", wide && "lg:ml-0")}>Pedido novo</span>
        </h3>
        <p className="flex min-w-0 items-center gap-1.5 lg:text-[13.5px]">
          <Contact className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{whatsapp ? formatPhone(whatsapp) : email}</span>
        </p>
      </div>
      <div className="min-w-0 text-muted-foreground">
        {items.map(({ sizeId, name: candle, size, quantity }) => (
          <p key={sizeId} className="break-words">
            {quantity} × {candle}, {size}
          </p>
        ))}
        <p className="mt-[5px]">
          {formatPrice(saleTotal(items, discountCents, shippingCents))} · CRM{test && " · teste"}
        </p>
      </div>
      <div className="min-w-0">
        {wide && <p className="text-muted-foreground max-lg:hidden">{columnNames.customer}</p>}
        <p className={cn("flex items-start gap-1.5 lg:text-[13.5px]", bad && "font-semibold text-destructive")}>
          <Icon className="mt-[3px] size-[15px] shrink-0 lg:mt-0.5" aria-hidden="true" />
          <span className="min-w-0 break-words">{text}</span>
        </p>
        {why && <p className="break-words text-muted-foreground lg:text-[13.5px]">{why}</p>}
      </div>
      {hasButtons && (
        <div data-actions className="mt-[3px] flex justify-end gap-1.5">
          {can.correct && (
            <Button asChild className={main}>
              <Link to={{ pathname: `/admin/pedidos/novo/${id}`, search }} state={{ fromBoard: true } satisfies OpenedBy} preventScrollReset draggable={false}>
                Corrigir
              </Link>
            </Button>
          )}
          {can.retry && (
            <Button className={main} disabled={busy} onClick={() => void step(() => api.post(`/admin/sales/requests/${id}/retry`), "A loja perguntou de novo ao CRM.")}>
              Tentar de novo
            </Button>
          )}
          {can.letGo && (
            <CardMenu
              title={title}
              items={[{ key: "go", icon: <TriangleAlert />, title: "Deixar para lá", detail: request.inDoubt ? "Antes, confira no CRM" : "Ele sai do quadro", danger: true, onSelect: () => setAsking(true) }]}
            >
              <Button variant="outline" disabled={busy} className="size-11 shrink-0 border-input bg-card has-[>svg]:px-0 lg:size-[34px]" aria-label={`Mais opções de ${title}`}>
                <Ellipsis />
              </Button>
            </CardMenu>
          )}
        </div>
      )}
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deixar este pedido para lá?</AlertDialogTitle>
            <AlertDialogDescription>
              {request.inDoubt
                ? "O CRM não respondeu, e a venda pode existir por lá. Confira no CRM antes: se ela existir, ela ainda chega aqui, sem o CPF e o endereço que você digitou."
                : "Ele sai do quadro, e o que foi digitado é apagado. A venda não foi criada no CRM."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={letGo}>{request.inDoubt ? "Já conferi, deixar para lá" : "Deixar para lá"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
