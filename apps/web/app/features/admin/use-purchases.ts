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

/** The page of the list that comes after a card. */
export function readAfter(query: URLSearchParams, last: string) {
  const after = new URLSearchParams(query);
  after.set("after", last);
  return api.get<BoardList>(`/admin/board/list?${after}`);
}

/** Puts a page after the ones that are there. */
export function joined(before: BoardList, next: BoardList): BoardList {
  const known = new Set(before.cards.map(({ id }) => id));
  return { ...before, cards: [...before.cards, ...next.cards.filter(({ id }) => !known.has(id))], more: next.more };
}

/** What is on the page, as it is now: the board, or as many pages of the list as were open. */
export async function readAgain(view: Shown["view"], query: URLSearchParams, open: number): Promise<Shown> {
  const answer = await readShown(view, query);
  if (answer.view === "board") return answer;
  let { list } = answer;
  while (list.more && list.cards.length < open) list = joined(list, await readAfter(query, list.cards.at(-1)?.id ?? ""));
  return { view: "list", list };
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
  /** How many cards of the list are open. */
  const open = useRef(0);
  open.current = shown.view === "list" ? shown.list.cards.length : 0;
  const { setCount } = useWaiting();
  const { view } = first;
  const search = query.toString();

  const refresh = useCallback(async () => {
    asked.current += 1;
    const turn = asked.current;
    const answer = await readAgain(view, new URLSearchParams(search), open.current).catch(() => null);
    setNow(new Date());
    // A slower answer to an older question says how it was, not how it is.
    if (turn !== asked.current) return;
    setTick(turn);
    if (!answer) return;
    if (answer.view === "board") {
      for (const number of newlyPaid(cards.current, answer.board.cards)) toast.success(`Pedido ${number} foi pago.`);
      cards.current = answer.board.cards;
      setCount(answer.board.waiting);
    }
    setShown(answer);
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
