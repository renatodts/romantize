import type { BoardCard, MessageChannel } from "@romantize/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useOutletContext } from "react-router";
import { toast } from "sonner";
import { ApiError, api } from "./api";
import { isPanelFor, type Panel, panelOf } from "./card-words";
import { errorMessage } from "./words";

/** What the board gives to the dialog that is over it. */
export interface BoardTools {
  refresh: () => Promise<void>;
  /** Changes with each answer of the board. */
  tick: number;
  now: Date;
}

/** Where a dialog was opened from, and at which step. */
export interface OpenedBy {
  fromBoard?: boolean;
  panel?: Panel;
  /** How its message goes, when that was chosen too. */
  channel?: MessageChannel;
}

/**
 * A purchase in its dialog. It is read again with the board, and what was typed in a step stays while that step
 * still fits. Someone who came straight to a step goes back to the board once it is done.
 */
export function useDialog<T extends { card: BoardCard }>(path: string, found: T) {
  const { refresh, tick, now } = useOutletContext<BoardTools>();
  const navigate = useNavigate();
  const { state, search } = useLocation();
  const { fromBoard, panel: start, channel } = (state ?? {}) as OpenedBy;
  const [current, setCurrent] = useState(found);
  const [asked, setAsked] = useState<Panel | undefined>(start);
  /** Goes up with each thing learned, so that an older answer is let go. */
  const turn = useRef(0);
  const seen = useRef(tick);

  const { card } = current;
  const chosen = asked && isPanelFor(card, asked) ? asked : undefined;
  const panel = chosen ?? panelOf(card);

  const close = useCallback(() => {
    if (fromBoard) void navigate(-1);
    else void navigate({ pathname: "/admin/pedidos", search }, { replace: true });
  }, [fromBoard, navigate, search]);

  const read = useCallback(async () => {
    turn.current += 1;
    const asking = turn.current;
    const after = await api.get<T>(path).catch(() => undefined);
    if (after && asking === turn.current) setCurrent(after);
    return after;
  }, [path]);

  useEffect(() => {
    if (tick === seen.current) return;
    seen.current = tick;
    void read();
  }, [tick, read]);

  const update = (after: T) => {
    turn.current += 1;
    setCurrent(after);
    void refresh();
  };
  const done = (after: T) => {
    update(after);
    setAsked(undefined);
    if (start && start === chosen && fromBoard) close();
  };
  /** The step was refused, so what is shown may be old. When it no longer fits, its reason goes with a message. */
  const fail = async (error: unknown) => {
    if (error instanceof ApiError && error.code === "invalid") return;
    const after = await read();
    void refresh();
    const fits = after && (panel === panelOf(after.card) || (chosen !== undefined && isPanelFor(after.card, chosen)));
    if (after && !fits) toast.error(errorMessage(error));
  };

  const reload = async () => {
    await Promise.all([read(), refresh()]);
  };

  return {
    current,
    panel,
    channel,
    now,
    close,
    done,
    update,
    fail,
    reload,
    open: setAsked,
    back: chosen && chosen !== panelOf(card) ? () => setAsked(undefined) : undefined,
  };
}
