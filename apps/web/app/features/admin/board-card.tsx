import { type BoardCard, formatPrice } from "@romantize/core";
import {
  Calendar,
  Check,
  CircleSlash,
  Clock,
  CreditCard,
  ExternalLink,
  Mail,
  MessageCircle,
  Phone,
  Send,
  Store,
  Tag,
  TriangleAlert,
  Truck,
  UserPen,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { cardName, contactText, isRed, type LineIcon, statusOf, troubles } from "./card-words";
import { saleTotal } from "./sale-words";
import { cn } from "./ui/cn";

const icons: Record<LineIcon, typeof Clock> = {
  clock: Clock,
  user: UserPen,
  calendar: Calendar,
  store: Store,
  tag: Tag,
  truck: Truck,
  check: Check,
  alert: TriangleAlert,
  off: CircleSlash,
  card: CreditCard,
  send: Send,
};

/** The address of the dialog of a purchase. */
export const pathOf = (card: BoardCard) =>
  card.kind === "sale" ? `/admin/pedidos/venda/${card.id}` : `/admin/pedidos/${card.number}`;

export const isFromCrm = (card: BoardCard) => card.kind === "sale" || card.sale !== null;

const lineLook = "flex items-start gap-1.5 lg:text-[13.5px]";

export function StatusLine({ card, now }: { card: BoardCard; now: Date }) {
  const { icon, text, bad } = statusOf(card, now);
  const Icon = icons[icon];
  return (
    <>
      <p className={cn(lineLook, bad && "font-semibold text-destructive")}>
        <Icon className="mt-[3px] size-[15px] lg:mt-0.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{text}</span>
      </p>
      {card.emailFailedAt && (
        <p className={cn(lineLook, "font-semibold text-destructive")}>
          <Mail className="mt-[3px] size-[15px] lg:mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">O último email não saiu</span>
        </p>
      )}
      {card.crmTrouble && (
        <p className={cn(lineLook, "font-semibold text-destructive")}>
          <MessageCircle className="mt-[3px] size-[15px] lg:mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{troubles[card.crmTrouble]}</span>
        </p>
      )}
    </>
  );
}

/** The whole card opens the purchase, and its buttons stay over that. */
export function CardLink({ card, className }: { card: BoardCard; className?: string }) {
  const { search } = useLocation();
  return (
    <Link
      to={{ pathname: pathOf(card), search }}
      state={{ fromBoard: true }}
      preventScrollReset
      draggable={false}
      className={cn("min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50", className)}
    >
      {cardName(card)}
    </Link>
  );
}

export function Contact({ card }: { card: BoardCard }) {
  const text = contactText(card);
  if (!text) return null;
  const Icon = card.whatsapp ? Phone : Mail;
  const url = card.whatsapp ? card.conversationUrl : null;
  return (
    <p className="flex min-w-0 items-center gap-1.5 lg:text-[13.5px]">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      {url ? (
        // Over the link of the card, with room for a finger.
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          title="Ver conversa no CRM"
          aria-label={`${text}, ver conversa no CRM`}
          className="relative z-10 -my-2 flex min-w-0 items-center gap-1.5 rounded py-2 underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:-my-0.5 lg:py-0.5"
        >
          <span className="truncate">{text}</span>
          <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </a>
      ) : (
        <span className="truncate">{text}</span>
      )}
    </p>
  );
}

const mostItems = 3;

export function PurchaseCard({ card, now, className, children }: { card: BoardCard; now: Date; className?: string; children?: ReactNode }) {
  const items = card.items.slice(0, mostItems);
  const others = card.items.length - items.length;
  return (
    <article
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)] gap-[5px] rounded-[10px] border bg-card p-3.5 text-[15px] shadow-xs lg:p-2.5 lg:text-sm lg:leading-[1.4]",
        isRed(card) && "border-l-4 border-l-destructive",
        className,
      )}
    >
      <h3 className="flex items-baseline gap-1.5 text-base font-semibold lg:text-[15px]">
        <CardLink card={card} />
        <span className="ml-auto shrink-0 text-[13px] font-medium text-muted-foreground">{card.kind === "sale" ? "Venda" : card.number}</span>
      </h3>
      <Contact card={card} />
      <div className="text-muted-foreground">
        {items.map(({ name, size, quantity }) => (
          <p key={`${name} ${size}`} className="break-words">
            {quantity} × {name}, {size}
          </p>
        ))}
        {others > 0 && <p>e mais {others}</p>}
      </div>
      <p className="text-muted-foreground">
        {formatPrice(card.kind === "sale" ? saleTotal(card) : card.totalCents)} · {isFromCrm(card) ? "CRM" : "site"}
        {card.test && " · teste"}
      </p>
      <StatusLine card={card} now={now} />
      {children}
    </article>
  );
}
