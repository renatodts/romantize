import type { BoardCard, BoardColumn } from "@romantize/core";
import { ArrowLeft, ArrowRightLeft, Copy, Ellipsis, ExternalLink, X } from "lucide-react";
import { createContext, type ReactNode, useContext, useId, useState } from "react";
import { createPortal } from "react-dom";
import { CardMenu, type MenuItem } from "./card-menu";
import { cardName, whenTime } from "./card-words";
import type { Moment } from "./purchase-history";
import { ConversationLink, copyText, TalkButton } from "./send-button";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Switch } from "./ui/switch";
import { useIsWide } from "./use-wide";

const SlotContext = createContext<HTMLElement | null>(null);

/** The button of the next step: in its place on a computer, and always at hand at the bottom of a phone. */
export function MainPlace({ children }: { children: ReactNode }) {
  const slot = useContext(SlotContext);
  const isWide = useIsWide();
  return isWide || !slot ? <div className="flex">{children}</div> : createPortal(children, slot);
}

export function MainButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <MainPlace>
      <Button className={cn("h-11 min-w-0 flex-1 whitespace-normal lg:h-[42px]", className)} {...props} />
    </MainPlace>
  );
}

const steps: [column: BoardColumn, name: string, short: string][] = [
  ["customer", "Cliente", "Cliente"],
  ["paid", "A preparar", "Preparar"],
  ["preparing", "Em preparo", "Preparo"],
  ["sent", "Enviado", "Enviado"],
  ["done", "Concluído", "Fim"],
];

function StepsBar({ column }: { column: BoardColumn }) {
  const at = steps.findIndex(([step]) => step === column);
  return (
    <ol aria-label="Onde está" className="flex gap-1.5 px-4 pt-3.5 pb-1 lg:px-6 lg:pt-0 lg:pb-4">
      {steps.map(([step, name, short], index) => (
        <li
          key={step}
          aria-current={index === at ? "step" : undefined}
          className={cn(
            "min-w-0 flex-1 truncate border-t-4 pt-1.5 text-[13px] text-muted-foreground",
            index < at && "border-t-primary",
            index === at && "border-t-ring font-semibold text-foreground",
          )}
        >
          <span className="lg:hidden">{short}</span>
          <span className="max-lg:hidden">{name}</span>
        </li>
      ))}
    </ol>
  );
}

interface FrameProps {
  card: BoardCard;
  /** What it is, such as `Pedido 1046`. */
  about: string;
  /** Whether it says that it came from the CRM. */
  isCrm?: boolean;
  /** Null for one that is over, or being canceled. */
  column: BoardColumn | null;
  /** Everything that can be done with it, for the "…" of a phone. */
  menu: MenuItem[];
  /** Only the destinations. */
  moves: MenuItem[];
  children: ReactNode;
  side: ReactNode;
  footer?: ReactNode;
  /** Opens the message to the customer. Absent while it is what the dialog shows. */
  onWrite?: () => void;
  onClose: () => void;
}

/** The purchase, over the board on a computer and in the whole screen of a phone. */
export function PurchaseFrame({ card, about, isCrm, column, menu, moves, children, side, footer, onWrite, onClose }: FrameProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const isWide = useIsWide();
  const number = card.kind === "order" ? card.number : "Venda";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        // Not the first button, which only closes it.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        // The message of what was just done is over the dialog, and is not outside it.
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest("[data-sonner-toaster]")) event.preventDefault();
        }}
        className="flex h-dvh max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 p-0 leading-[1.4] sm:max-w-none lg:h-auto lg:max-h-[calc(100svh-2.5rem)] lg:w-[calc(100%-3rem)] lg:max-w-[1020px] lg:rounded-[14px]"
      >
        <header className="flex items-center gap-2.5 max-lg:border-b max-lg:px-2 max-lg:py-2.5 lg:px-6 lg:pt-5 lg:pb-3.5">
          <Button variant="ghost" size="icon" className="size-10 shrink-0 lg:hidden" onClick={onClose} aria-label="Voltar para os pedidos">
            <ArrowLeft className="size-[18px]" />
          </Button>
          <DialogTitle className="min-w-0 truncate text-lg leading-tight lg:text-[22px] lg:tracking-tight">{cardName(card)}</DialogTitle>
          <DialogDescription className="shrink-0 text-[15px] max-lg:ml-auto max-lg:pr-2">
            <span className="lg:hidden">{number}</span>
            <span className="max-lg:hidden">{about}</span>
          </DialogDescription>
          {isCrm && <Tag className="max-lg:hidden">do CRM</Tag>}
          {card.test && <Tag title="Nada foi cobrado, e nada precisa ser enviado de verdade.">teste</Tag>}
          <Button variant="ghost" size="icon" className="-mr-2.5 ml-auto shrink-0 max-lg:hidden" onClick={onClose} aria-label="Fechar">
            <X className="size-[18px]" />
          </Button>
        </header>
        <SlotContext value={slot}>
          <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:flex-col lg:overflow-hidden">
            {column && column !== "canceling" && <StepsBar column={column} />}
            <div className="min-h-0 flex-1 lg:grid lg:grid-cols-[1.25fr_1fr] lg:overflow-y-auto lg:border-t">
              <div className="grid content-start gap-3 p-4 pb-0 lg:gap-4 lg:px-6 lg:py-5">{children}</div>
              <div className="grid content-start gap-3 p-4 pt-3 lg:gap-4 lg:bg-muted lg:px-6 lg:py-5">{side}</div>
            </div>
          </div>
        </SlotContext>
        <footer className="flex gap-2.5 border-t bg-card px-4 pt-3 pb-5 lg:hidden">
          {onWrite && <TalkButton card={card} onWrite={onWrite} className="size-11 shrink-0 has-[>svg]:px-0" />}
          <div ref={setSlot} className="flex min-w-0 flex-1" />
          {!isWide && menu.length > 0 && (
            <CardMenu title={`${cardName(card)} · ${number}`} items={menu}>
              <Button variant="outline" className="size-11 shrink-0 border-input bg-card" aria-label="Mais opções">
                <Ellipsis />
              </Button>
            </CardMenu>
          )}
        </footer>
        {(moves.length > 0 || footer) && (
          <footer className="flex gap-2.5 border-t bg-card px-6 py-3.5 max-lg:hidden">
            {isWide && moves.length > 0 && (
              <CardMenu title="Mover para…" items={moves} align="start">
                <Button variant="outline" className="h-10 border-input bg-card">
                  <ArrowRightLeft /> Mover para…
                </Button>
              </CardMenu>
            )}
            {footer}
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}

const Tag = ({ className, ...props }: React.ComponentProps<"span">) => (
  <span className={cn("shrink-0 rounded-full border px-2 py-px text-xs font-medium text-muted-foreground", className)} {...props} />
);

/** One of the white boxes of the dialog. */
export function Box({ title, now, children }: { title?: string; now?: boolean; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl border bg-card p-4">
      {title && (
        <h3 className={cn("text-[15px] font-semibold", now && "max-lg:first-letter:uppercase")}>
          {now && <span className="max-lg:hidden">Agora: </span>}
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}

/** A part of the right side: plain on a computer, a box on a phone. */
export function SideBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5 max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:p-4">
      <h3 className="text-[15px] font-semibold lg:mb-1.5">{title}</h3>
      {children}
    </section>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

/** Something to know before going on. */
export function Notice({ title, children, bad = false, action }: { title: string; children: ReactNode; bad?: boolean; action?: ReactNode }) {
  return (
    <Alert role="note" className={cn("bg-card", bad && "border-l-4 border-l-destructive")}>
      <AlertTitle className="line-clamp-none">{title}</AlertTitle>
      <AlertDescription>
        <p>{children}</p>
        {action}
      </AlertDescription>
    </Alert>
  );
}

interface ChoiceProps {
  name: string;
  checked: boolean;
  onCheck: () => void;
  title: string;
  detail: ReactNode;
}

export function Choice({ name, checked, onCheck, title, detail }: ChoiceProps) {
  const id = useId();
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-[10px] border bg-card px-[13px] py-[11px] text-[15px] has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50",
        checked && "border-2 border-primary px-3 py-2.5",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onCheck}
        aria-labelledby={`${id}-title`}
        aria-describedby={id}
        className="mt-0.5 size-[17px] shrink-0 appearance-none rounded-full border-[1.5px] border-input outline-none checked:border-[5px] checked:border-primary"
      />
      <span className="min-w-0 flex-1">
        <span id={`${id}-title`}>{title}</span>
        <span id={id} className="block text-[13.5px] text-muted-foreground">
          {detail}
        </span>
      </span>
    </label>
  );
}

export function InvoiceSwitch({ issued, disabled, onChange }: { issued: boolean; disabled: boolean; onChange: (issued: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2.5 rounded-[10px] border bg-card px-[13px] py-[11px] text-[15px]">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        Nota fiscal emitida
        <span className="block text-[13.5px] text-muted-foreground max-lg:hidden">
          {issued ? "A chave dela vai na etiqueta." : "Sem ela, vai a declaração de conteúdo."}
        </span>
      </label>
      <Switch
        id={id}
        checked={issued}
        disabled={disabled}
        onCheckedChange={onChange}
        className="h-[22px]! w-[38px]! [&>span]:size-[18px]! [&>span]:data-[state=checked]:translate-x-[17px]! [&>span]:data-[state=unchecked]:translate-x-px!"
      />
    </div>
  );
}

export function Values({ lines, note }: { lines: (readonly [string, ReactNode])[]; note?: string }) {
  return (
    <>
      <dl className="grid gap-2.5 text-[14.5px]">
        {lines.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-3">
            <dt className="min-w-0 break-words text-muted-foreground">{name}</dt>
            <dd className="shrink-0 text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {note && <Hint>{note}</Hint>}
    </>
  );
}

const phoneBox = "max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:p-4";

interface CustomerProps {
  card: BoardCard;
  whatsapp: string;
  email: string;
  cpf?: string;
  address?: string[];
  onWrite?: () => void;
}

export function Customer({ card, whatsapp, email, cpf, address = [], onWrite }: CustomerProps) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:gap-2.5">
      <h3 className="text-[15px] font-semibold max-lg:sr-only lg:mb-1.5">Cliente</h3>
      <div className={cn("grid gap-2.5 text-[14.5px]", phoneBox)}>
        {whatsapp && (
          <p className="flex items-center justify-between gap-3">
            {whatsapp}
            {card.conversationUrl && (
              <a href={card.conversationUrl} target="_blank" rel="noreferrer" className="-my-3 flex min-h-11 items-center gap-2 underline-offset-4 hover:underline lg:hidden">
                Ver conversa <ExternalLink className="size-[18px]" aria-hidden="true" />
              </a>
            )}
          </p>
        )}
        {email && <p className="break-all">{email}</p>}
        {cpf && <p>CPF {cpf}</p>}
      </div>
        {address.length > 0 && (
          <div className={cn("flex items-end gap-1.5 text-[14.5px] text-muted-foreground max-lg:items-center max-lg:justify-between", phoneBox)}>
            <address className="not-italic">
              <span className="block">{address.slice(0, 2).join(", ")}</span>
              <span className="block">{address.slice(2).join(", ").replace("CEP ", "")}</span>
            </address>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copiar endereço"
              title="Copiar endereço"
              onClick={() => void copyText(address.join("\n"), "Endereço copiado.")}
            >
              <Copy className="size-[18px]" />
            </Button>
          </div>
        )}
      <div className="mt-2 flex flex-wrap gap-2 empty:hidden max-lg:hidden">
        {onWrite && <TalkButton card={card} onWrite={onWrite} label="Escrever" className="flex-1" />}
        {card.conversationUrl && <ConversationLink url={card.conversationUrl} label={onWrite ? "Ver conversa" : "Ver conversa no CRM"} className="flex-1" />}
      </div>
    </section>
  );
}

export function History({ moments, now }: { moments: Moment[]; now: Date }) {
  return (
    <SideBox title="Histórico">
      <ul className="grid gap-[9px] text-sm">
        {moments.map(({ at, text, by }) => (
          <li key={`${at} ${text}`} className="min-w-0 break-words">
            {text}
            <span className="text-muted-foreground">
              {" · "}
              {by && `${by}, `}
              {whenTime(at, now)}
            </span>
          </li>
        ))}
      </ul>
    </SideBox>
  );
}
