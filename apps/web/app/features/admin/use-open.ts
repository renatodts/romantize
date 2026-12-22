import type { BoardCard, BoardSale, MessageChannel } from "@romantize/core";
import { useLocation, useNavigate } from "react-router";
import { pathOf } from "./board-card";
import type { Panel } from "./card-words";
import type { OpenedBy } from "./use-dialog";

/** Opens a purchase over the board, at a step of it. */
export function useOpen() {
  const navigate = useNavigate();
  const { search } = useLocation();
  return (card: BoardCard, panel: Panel, channel?: MessageChannel) =>
    void navigate({ pathname: pathOf(card), search }, { state: { fromBoard: true, panel, channel } satisfies OpenedBy, preventScrollReset: true });
}

/** Opens the form of a sale over what is there. */
export function useEdit() {
  const navigate = useNavigate();
  const { search } = useLocation();
  return (sale: BoardSale) =>
    void navigate({ pathname: `${pathOf(sale)}/editar`, search }, { state: { fromBoard: true } satisfies OpenedBy, preventScrollReset: true });
}
