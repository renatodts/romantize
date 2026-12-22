import { type BoardCard, messageKind, messageLink } from "@romantize/core";
import { Ellipsis } from "lucide-react";
import { CardMenu } from "./card-menu";
import { type Act, cardName, mainOf, type Panel, writePanelOf } from "./card-words";
import { menuItems } from "./purchase-menu";
import { chatOf, TalkButton, Ways } from "./send-button";
import { Button } from "./ui/button";
import { useActs } from "./use-acts";
import { useEdit, useOpen } from "./use-open";

const small = "size-11 shrink-0 has-[>svg]:px-0 lg:size-[34px]";

/** The buttons of a card: the next step, the conversation and everything else. */
export function CardActions({ card, onDone }: { card: BoardCard; onDone: () => Promise<void> }) {
  const { act: does, busy } = useActs(onDone);
  const act = (name: Act) => does(card, name);
  const opens = useOpen();
  const edits = useEdit();
  const edit = () => card.kind === "sale" && edits(card);
  const open = (panel: Panel) => opens(card, panel);
  const main = mainOf(card);
  const mainButton = main && (
    <Button
      // Where its words do not fit beside the others, it has a row of its own.
      className="h-11 min-w-0 max-w-full flex-[1_0_auto] px-1 lg:h-[34px] lg:text-[13.5px]"
      disabled={busy}
      onClick={() => (main.does === "act" ? void act(main.act) : open(main.panel))}
    >
      <span className="truncate">{main.label}</span>
    </Button>
  );
  return (
    <div data-actions className="relative z-10 mt-[3px] flex flex-wrap justify-end gap-1.5">
      {main?.does === "write" ? (
        <span className="flex max-w-full flex-[1_0_auto]">
          <Ways
            card={card}
            link={card.whatsapp ? messageLink(card, messageKind(card)) : null}
            channel={card.whatsapp ? chatOf(card) : "email"}
            onChoose={(channel) => opens(card, main.panel, channel)}
          >
            {mainButton}
          </Ways>
        </span>
      ) : (
        mainButton
      )}
      <span className="flex shrink-0 gap-1.5">
      {main?.does !== "write" && !(card.kind === "sale" && card.typed) && <TalkButton card={card} onWrite={() => open(writePanelOf(card))} className={small} />}
      <CardMenu title={`${cardName(card)} · ${card.kind === "sale" ? "Venda" : card.number}`} items={menuItems(card, { open, act, edit })}>
        <Button variant="outline" className={`${small} border-input bg-card`} aria-label={`Mais opções de ${cardName(card)}`}>
          <Ellipsis />
        </Button>
      </CardMenu>
      </span>
    </div>
  );
}
