import type { BoardCard } from "@romantize/core";
import { Ellipsis } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { pathOf } from "./board-card";
import { CardMenu } from "./card-menu";
import { askOf, cardName, mainOf, type Panel } from "./card-words";
import { menuItems } from "./purchase-menu";
import { SendButton, TalkButton } from "./send-button";
import { Button } from "./ui/button";
import { useActs } from "./use-acts";

const small = "size-11 shrink-0 has-[>svg]:px-0 lg:size-[34px]";

/** The buttons of a card: the next step, the conversation and everything else. */
export function CardActions({ card, onDone }: { card: BoardCard; onDone: () => Promise<void> }) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { act, busy } = useActs(card.kind === "order" ? card.number : null, onDone);
  const open = (panel: Panel) => void navigate({ pathname: pathOf(card), search }, { state: { fromBoard: true, panel }, preventScrollReset: true });
  const main = mainOf(card);
  const message = askOf(card);
  const asks = main?.does === "ask" && message;
  return (
    <div className="relative z-10 mt-[3px] flex flex-wrap justify-end gap-1.5">
      {asks && <SendButton card={card} message={message} label={main.label} />}
      {main && main.does !== "ask" && (
        <Button
          // Where its words do not fit beside the others, it has a row of its own.
          className="h-11 max-w-full flex-[1_0_auto] px-1 lg:h-[34px] lg:text-[13.5px]"
          disabled={busy}
          onClick={() => (main.does === "prepare" ? act("preparing", {}, "Pedido em preparo.") : open(main.panel))}
        >
          <span className="truncate">{main.label}</span>
        </Button>
      )}
      <span className="flex shrink-0 gap-1.5">
      {!asks && <TalkButton card={card} className={small} />}
      <CardMenu title={`${cardName(card)} · ${card.kind === "sale" ? "Venda" : card.number}`} items={menuItems(card, { open, act })}>
        <Button variant="outline" className={`${small} border-input bg-card`} aria-label={`Mais opções de ${cardName(card)}`}>
          <Ellipsis />
        </Button>
      </CardMenu>
      </span>
    </div>
  );
}
