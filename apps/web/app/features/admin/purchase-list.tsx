import type { BoardList } from "@romantize/core";
import { formatPrice } from "@romantize/core";
import { CardLink, Contact, isFromCrm, StatusLine } from "./board-card";
import { CardActions } from "./card-actions";
import { columnNames, isRed } from "./card-words";
import { RequestCard } from "./request-card";
import { saleTotal } from "./sale-words";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";

interface ListProps {
  list: BoardList;
  now: Date;
  /** What to say when there is nothing. */
  empty: string;
  loading: boolean;
  onMore: () => void;
  onDone: () => Promise<void>;
}

/** Every purchase, the newest first. */
export function PurchaseList({ list, now, empty, loading, onMore, onDone }: ListProps) {
  if (list.cards.length + list.requests.length === 0) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <>
      <ul className="grid gap-2">
        {list.requests.map((card) => (
          <li key={card.id}>
            <RequestCard card={card} asks={list.asks} onDone={onDone} wide />
          </li>
        ))}
        {list.cards.map((card) => (
          <li
            key={card.id}
            className={cn(
              "relative grid gap-x-4 gap-y-1.5 rounded-[10px] border bg-card p-3.5 text-[15px] shadow-xs lg:grid-cols-[1.3fr_1.4fr_1.4fr_15rem] lg:items-center lg:px-4 lg:py-2.5 lg:text-sm",
              isRed(card) && "border-l-4 border-l-destructive",
            )}
          >
            <div className="min-w-0">
              <h2 className="flex items-baseline gap-1.5 text-base font-semibold lg:text-[15px]">
                <CardLink card={card} />
                <span className="shrink-0 text-[13px] font-medium text-muted-foreground max-lg:ml-auto">
                  {card.kind === "sale" ? "Venda" : card.number}
                </span>
              </h2>
              <Contact card={card} />
            </div>
            <div className="min-w-0 text-muted-foreground">
              <p className="truncate">{card.items.map(({ name, size, quantity }) => `${quantity} × ${name}, ${size}`).join("; ")}</p>
              <p>
                {formatPrice(card.kind === "sale" ? saleTotal(card) : card.totalCents)} · {isFromCrm(card) ? "CRM" : "site"}
                {card.test && " · teste"}
              </p>
            </div>
            <div className="min-w-0">
              {card.column && <p className="text-muted-foreground max-lg:hidden">{columnNames[card.column]}</p>}
              <StatusLine card={card} now={now} />
            </div>
            <CardActions card={card} onDone={onDone} />
          </li>
        ))}
      </ul>
      {list.more && (
        <Button variant="outline" className="justify-self-center" onClick={onMore} disabled={loading}>
          {loading ? "Buscando…" : "Ver mais"}
        </Button>
      )}
    </>
  );
}
