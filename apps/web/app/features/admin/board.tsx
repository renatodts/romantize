import { type Board, type BoardColumn, boardColumns, mostCards } from "@romantize/core";
import { type TouchEvent, useEffect, useRef, useState } from "react";
import { PurchaseCard } from "./board-card";
import { CardActions } from "./card-actions";
import { columnHints, columnNames, emptyColumns, firstColumn } from "./card-words";
import { cn } from "./ui/cn";

/** "Cancelamento" is there only while there is something in it. */
const columnsOf = ({ counts }: Board) => boardColumns.filter((column) => column !== "canceling" || counts.canceling > 0);

interface BoardProps {
  board: Board;
  now: Date;
  onDone: () => Promise<void>;
}

export function BoardColumns({ board, ...props }: BoardProps) {
  return (
    <div className="flex min-h-0 flex-1 gap-2.5 overflow-x-auto max-lg:hidden">
      {columnsOf(board).map((column) => (
        <section key={column} aria-label={columnNames[column]} className="flex min-w-[186px] flex-1 flex-col rounded-t-xl bg-muted">
          <header className="px-3 pt-2.5 pb-2">
            <h2 className="flex justify-between text-[15px] font-semibold">
              {columnNames[column]}
              <span className="font-medium text-muted-foreground">{board.counts[column]}</span>
            </h2>
            <p className="text-[13px] text-muted-foreground">{columnHints[column]}</p>
          </header>
          <ColumnCards board={board} column={column} {...props} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4" />
        </section>
      ))}
    </div>
  );
}

function ColumnCards({ board, column, now, onDone, className }: BoardProps & { column: BoardColumn; className?: string }) {
  const cards = board.cards.filter((card) => card.column === column);
  const others = board.counts[column] - cards.length;
  return (
    <div className={cn("grid content-start gap-3 lg:gap-2", className)}>
      {cards.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">{emptyColumns[column]}</p>}
      {cards.map((card) => (
        <PurchaseCard key={card.id} card={card} now={now}>
          <CardActions card={card} onDone={onDone} />
        </PurchaseCard>
      ))}
      {others > 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          Aqui estão {mostCards}. {others === 1 ? "O outro está" : `Os outros ${others} estão`} na Lista.
        </p>
      )}
    </div>
  );
}

/** How far a finger goes sideways to change the column. */
const slide = 60;

/** One column at a time, for a phone. */
export function BoardTabs({ board, ...props }: BoardProps) {
  const [column, setColumn] = useState(() => firstColumn(board.cards));
  const columns = columnsOf(board);
  const shown = columns.includes(column) ? column : firstColumn(board.cards);
  const start = useRef<{ x: number; y: number } | null>(null);
  const tabs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = tabs.current;
    const tab = list?.querySelector<HTMLElement>(`[data-column="${shown}"]`);
    if (!list || !tab) return;
    // Only as far as it takes to show the whole tab.
    const [first, last] = [tab.offsetLeft - 16, tab.offsetLeft + tab.clientWidth + 16 - list.clientWidth];
    if (list.scrollLeft > first || list.scrollLeft < last) list.scrollTo({ left: list.scrollLeft > first ? first : last, behavior: "smooth" });
  }, [shown]);

  function end(event: TouchEvent) {
    const from = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (!from || !touch) return;
    const [x, y] = [touch.clientX - from.x, touch.clientY - from.y];
    if (Math.abs(x) < slide || Math.abs(x) < Math.abs(y) * 1.5) return;
    const next = columns[columns.indexOf(shown) + (x < 0 ? 1 : -1)];
    if (next) setColumn(next);
  }

  return (
    <div className="flex flex-1 flex-col lg:hidden">
      <div ref={tabs} role="tablist" aria-label="Colunas" className="relative flex gap-[18px] overflow-x-auto border-b px-4 whitespace-nowrap [scrollbar-width:none]">
        {columns.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            id={`tab-${one}`}
            data-column={one}
            aria-selected={one === shown}
            aria-controls="column"
            onClick={() => setColumn(one)}
            className={cn("shrink-0 border-b-[3px] border-transparent py-3 text-muted-foreground", one === shown && "border-ring font-semibold text-foreground")}
          >
            {one === "customer" ? "Cliente" : columnNames[one]} {board.counts[one]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="column"
        aria-labelledby={`tab-${shown}`}
        className="flex-1 px-4 py-3.5"
        onTouchStart={({ touches }) => {
          const touch = touches[0];
          start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={end}
      >
        <ColumnCards board={board} column={shown} {...props} />
      </div>
    </div>
  );
}
