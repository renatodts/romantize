import { type Board, type BoardColumn, boardColumns, mostCards } from "@romantize/core";
import { Ban, Check, PanelTopOpen } from "lucide-react";
import { type PointerEvent, type TouchEvent, useEffect, useRef, useState } from "react";
import { PurchaseCard } from "./board-card";
import { CardActions } from "./card-actions";
import { RequestCard } from "./request-card";
import { columnHints, columnNames, type Drop, dropOf, emptyColumns, firstColumn, moveOf } from "./card-words";
import { cn } from "./ui/cn";
import { useActs } from "./use-acts";
import { useDrag } from "./use-drag";
import { useOpen } from "./use-open";

/** "Cancelamento" is there only while there is something in it, or a card could be taken to it. */
const columnsOf = ({ counts }: Board, isDragging = false) =>
  boardColumns.filter((column) => column !== "canceling" || counts.canceling > 0 || isDragging);

interface BoardProps {
  board: Board;
  now: Date;
  onDone: () => Promise<void>;
}

interface Moved {
  id: string;
  to: BoardColumn;
}

/** The board with a card already in the column it is going to. */
function withMoved(board: Board, moved: Moved): Board {
  const from = board.cards.find(({ id }) => id === moved.id)?.column;
  if (!from || from === moved.to) return board;
  const { id, to } = moved;
  return {
    ...board,
    cards: board.cards.map((card) => (card.id === id ? { ...card, column: to } : card)),
    counts: { ...board.counts, [from]: board.counts[from] - 1, [to]: board.counts[to] + 1 },
  };
}

/** How much wider a card is in the air. */
const lifted = 16;

/** Every column, for a computer. A card can be taken from one to another. */
export function BoardColumns({ board: found, now, onDone }: BoardProps) {
  const area = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<Moved[]>([]);
  /** How many of them were not answered. */
  const waiting = useRef(0);
  const { act } = useActs(onDone);
  const open = useOpen();
  const board = moved.reduce(withMoved, found);
  const cardOf = (id: string) => found.cards.find((card) => card.id === id);

  async function drop(id: string, to: BoardColumn) {
    const card = cardOf(id);
    if (!card || card.column === to) return;
    const move = moveOf(card, to);
    if (move.panel) return open(card, move.panel);
    if (!move.act) return;
    setMoved((before) => [...before, { id, to }]);
    waiting.current += 1;
    await act(card, move.act);
    waiting.current -= 1;
    // Together, because the answer that shows the first may be the one that the last asked for.
    if (waiting.current === 0) setMoved([]);
  }

  const { drag, ghost, start, cancel } = useDrag({ board: area, onDrop: (id, to) => void drop(id, to) });
  const taken = drag && cardOf(drag.id);
  const isGone = drag !== null && !taken;
  // It left the board while it was in the air.
  useEffect(() => {
    if (isGone) cancel();
  }, [isGone, cancel]);

  return (
    <div ref={area} className="flex min-h-0 flex-1 gap-2.5 overflow-x-auto max-lg:hidden">
      {columnsOf(board, Boolean(taken)).map((column) => (
        <section key={column} data-drop={column} aria-label={columnNames[column]} className="flex min-w-[186px] flex-1 flex-col rounded-t-xl bg-muted">
          <header className="px-3 pt-2.5 pb-2">
            <h2 className="flex justify-between text-[15px] font-semibold">
              {columnNames[column]}
              {(column !== "canceling" || board.counts.canceling > 0) && (
                <span className="font-medium text-muted-foreground">{board.counts[column]}</span>
              )}
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {column === "canceling" && board.counts.canceling === 0 ? "Pedir ou decidir" : columnHints[column]}
            </p>
          </header>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <ColumnCards
              board={board}
              column={column}
              now={now}
              onDone={onDone}
              onTake={(event, id) => {
                if (!moved.some((one) => one.id === id)) start(event, id);
              }}
              taken={taken?.id}
              className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
            />
            {taken && taken.column !== column && <DropPlace {...dropOf(taken, column)} />}
          </div>
        </section>
      ))}
      {taken && (
        <div ref={ghost} aria-hidden="true" inert className="pointer-events-none fixed top-0 left-0 z-40" style={{ width: drag.width + lifted }}>
          <PurchaseCard card={taken} now={now} className="-rotate-3 shadow-[0_14px_34px_#2f211a55]">
            <CardActions card={taken} onDone={onDone} />
          </PurchaseCard>
        </div>
      )}
    </div>
  );
}

const looks = {
  now: { Icon: Check, className: "border-[#3f6b4a] bg-[#e4eee5] text-[#28492f]" },
  opens: { Icon: PanelTopOpen, className: "border-ring bg-[#f8e9e0] text-[#74351f]" },
  refused: { Icon: Ban, className: "border-input bg-muted text-muted-foreground" },
};

/** What letting go in a column does, over its cards. */
function DropPlace({ verdict, title, detail }: Drop) {
  const { Icon, className } = looks[verdict];
  return (
    <div
      className={cn(
        "absolute inset-0 z-20 flex flex-col items-center gap-2 rounded-t-[10px] border-2 border-b-0 border-dashed px-3 pt-[90px] text-center text-sm",
        className,
      )}
    >
      <Icon className="size-[30px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <b className="text-base font-semibold">{title}</b>
      <span>{detail}</span>
    </div>
  );
}

interface CardsProps extends BoardProps {
  column: BoardColumn;
  className?: string;
  /** Only where a card can be taken to another column. */
  onTake?: (event: PointerEvent<HTMLElement>, id: string) => void;
  /** The card that is in the air. */
  taken?: string;
}

function ColumnCards({ board, column, now, onDone, className, onTake, taken }: CardsProps) {
  const cards = board.cards.filter((card) => card.column === column);
  // They come first, because the CRM has yet to confirm them.
  const requests = column === "customer" ? board.requests : [];
  const others = board.counts[column] - cards.length - requests.length;
  return (
    <div className={cn("grid content-start gap-3 lg:gap-2", className)}>
      {cards.length + requests.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">{emptyColumns[column]}</p>}
      {requests.map((card) => (
        <RequestCard key={card.id} card={card} asks={board.asks} onDone={onDone} />
      ))}
      {cards.map((card) => (
        <div key={card.id} className={cn("min-w-0", card.id === taken && "opacity-35")} onPointerDown={onTake && ((event) => onTake(event, card.id))}>
          <PurchaseCard card={card} now={now}>
            <CardActions card={card} onDone={onDone} />
          </PurchaseCard>
        </div>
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
