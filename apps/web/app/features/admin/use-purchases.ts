import type { Board, BoardCard, BoardList } from "@romantize/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { newlyPaid } from "./card-words";
import { useWaiting } from "./waiting";

const pause = 20_000;

export type Shown = { view: "board"; board: Board } | { view: "list"; list: BoardList };

export const readShown = async (view: Shown["view"], query: URLSearchParams): Promise<Shown> =>
  view === "board"
    ? { view, board: await api.get<Board>(`/admin/board?${query}`) }
    : { view, list: await api.get<BoardList>(`/admin/board/list?${query}`) };

/** Puts the newest answer over a list that has more pages than it. */
function joined(before: BoardList, first: BoardList): BoardList {
  if (before.cards.length <= first.cards.length) return first;
  const fresh = new Set(first.cards.map(({ id }) => id));
  return { cards: [...first.cards, ...before.cards.filter(({ id }) => !fresh.has(id))], more: before.more };
}

/**
 * What is on the page, asked again every 20 seconds while someone looks at it, and after each step. An answer that
 * does not come leaves what was there.
 */
export function usePurchases(first: Shown, query: URLSearchParams) {
  const [shown, setShown] = useState(first);
  /** Goes up with each answer, so that an open dialog asks again too. */
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const asked = useRef(0);
  const cards = useRef<BoardCard[]>(first.view === "board" ? first.board.cards : []);
  const { setCount } = useWaiting();
  const { view } = first;
  const search = query.toString();

  const refresh = useCallback(async () => {
    asked.current += 1;
    const turn = asked.current;
    const answer = await readShown(view, new URLSearchParams(search)).catch(() => null);
    setNow(new Date());
    // A slower answer to an older question says how it was, not how it is.
    if (turn !== asked.current) return;
    setTick(turn);
    if (!answer) return;
    if (answer.view === "board") {
      for (const number of newlyPaid(cards.current, answer.board.cards)) toast.success(`Pedido ${number} foi pago.`);
      cards.current = answer.board.cards;
      setCount(answer.board.waiting);
      setShown(answer);
    } else {
      setShown((before) => (before.view === "list" ? { view: "list", list: joined(before.list, answer.list) } : answer));
    }
  }, [view, search, setCount]);

  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(ask, pause);
    document.addEventListener("visibilitychange", ask);
    return () => {
      asked.current += 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [refresh]);

  return { shown, setShown, refresh, tick, now };
}
