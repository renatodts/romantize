import {
  type BoardCard,
  formatPhone,
  longestMessage,
  type MessageChannel,
  type MessageForm,
  messageKind,
  type TeamMessage,
  whatsappUrl,
  wholeText,
} from "@romantize/core";
import { Mail, MessageCircle } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "./api";
import { heldBy, lastSent, messageOf, shortLink, whyFailed } from "./message-words";
import { Hint, MainPlace, Notice } from "./purchase-frame";
import { SaveError, useSave } from "./save";
import { chatOf, ConversationLink, Ways } from "./send-button";
import { Button } from "./ui/button";
import { undoMs } from "./use-acts";
import { errorMessage } from "./words";

/** What a page with this box has: a purchase and what was already sent about it. */
interface Written {
  card: BoardCard;
  messages: TeamMessage[];
}

export interface WriteProps<T extends Written> {
  current: T;
  now: Date;
  /** The one chosen on the card. */
  channel?: MessageChannel;
  onDone: (after: T) => void;
  onFail: (error: unknown) => Promise<void>;
  /** Puts in the dialog what is known now, without leaving the box. */
  onUpdate: (after: T) => void;
  /** Reads the purchase again, also after its dialog was closed. */
  reload: () => Promise<void>;
}

/** The message that fits the purchase now. What was typed stays while it is still that one. */
export const WriteBox = <T extends Written>(props: WriteProps<T>) => <Box key={messageKind(props.current.card)} {...props} />;

const pathOf = (card: BoardCard) => (card.kind === "sale" ? `/admin/sales/${card.id}` : `/admin/orders/${card.number}`);

async function forget(id: string, reload: () => Promise<void>) {
  try {
    await api.delete(`/admin/messages/${id}`);
    toast.success("O registro do envio saiu.");
  } catch (error) {
    toast.error(errorMessage(error));
  }
  await reload();
}

const small = "h-11 text-foreground lg:h-9";

const Another = (props: React.ComponentProps<typeof Button>) => <Button variant="outline" className={`border-input bg-card ${small}`} {...props} />;

function Box<T extends Written>({ current, now, channel: chosen, onDone, onFail, onUpdate, reload }: WriteProps<T>) {
  const { card, messages } = current;
  const { whatsapp, email } = card;
  const { kind, text: ready, link } = messageOf(card);
  const [typed, setTyped] = useState<string>();
  const [wanted, setWanted] = useState(chosen);
  /** The message that the person looked for in the conversation, and did not find. */
  const [looked, setLooked] = useState<string>();
  const { save, saving, error } = useSave();
  const field = useId();
  /** The message being sent, so that trying again is not another one. */
  const last = useRef({ id: "", of: "" });
  // Kept as state, because the menu is as wide as it.
  const [whole, setWhole] = useState<HTMLElement | null>(null);

  const text = typed ?? ready;
  const channel: MessageChannel = whatsapp && (wanted !== "email" || !email) ? (wanted === "whatsapp" ? wanted : chatOf(card)) : "email";
  if (!whatsapp && !email) return null;
  const isChat = channel !== "email";
  /** By the person, because the CRM did not send it. */
  const isOther = channel === "whatsapp" && chatOf(card) === "crm";
  // The words that only start a conversation are finished in WhatsApp, or here.
  const isUnfinished = channel !== "whatsapp" && kind === "talk" && text.trim() === ready;
  const sentBefore = lastSent(card, messages, kind, now);
  const newest = messages[0];
  const held = heldBy(messages, card.conversationUrl !== null, now);
  const isHeld = held !== null && looked !== newest?.id;
  const failed = card.crmTrouble === "failed" ? newest : undefined;

  async function send() {
    const of = `${channel} ${text}`;
    if (last.current.of !== of) last.current = { id: crypto.randomUUID(), of };
    const { id } = last.current;
    // Opened by the click itself, because browsers block one that opens after an answer.
    const tab = channel === "whatsapp" ? window.open("about:blank", "_blank") : null;
    let refused: unknown;
    const after = await save(() =>
      api.post<T>(`${pathOf(card)}/messages`, { id, kind, channel, text, ...(looked && { despite: looked }) } satisfies MessageForm).catch((failure) => {
        refused = failure;
        throw failure;
      }),
    );
    if (!after) {
      tab?.close();
      return onFail(refused);
    }
    last.current = { id: "", of: "" };
    // Whoever looked, looked for the message of before.
    setLooked(undefined);
    if (channel === "crm") {
      const state = after.messages.find((message) => message.id === id)?.state;
      // What happened is said in the box, with what to do about it.
      if (state !== "sent" && state !== "waiting") return onUpdate(after);
      toast.success(state === "sent" ? "Mensagem enviada." : "A mensagem está saindo.");
      return onDone(after);
    }
    if (channel === "email") {
      toast.success("O email sai em instantes.");
    } else {
      const url = whatsappUrl(whatsapp, wholeText(text, link));
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      }
      toast.success(tab ? "Envie a mensagem no WhatsApp." : "O navegador não abriu o WhatsApp.", {
        duration: tab ? undoMs : Number.POSITIVE_INFINITY,
        action: tab ? undefined : { label: "Abrir o WhatsApp", onClick: () => window.open(url, "_blank", "noopener") },
        cancel: { label: "Não enviei", onClick: () => void forget(id, reload) },
      });
    }
    onDone(after);
  }

  const Icon = isChat ? MessageCircle : Mail;
  return (
    <>
      {failed && (
        <Notice
          title="A mensagem não saiu"
          bad
          action={
            <span className="mt-1.5 flex flex-wrap gap-2">
              {email && channel !== "email" && <Another onClick={() => setWanted("email")}>Enviar por email</Another>}
              {channel !== "whatsapp" && <Another onClick={() => setWanted("whatsapp")}>Usar o WhatsApp comum</Another>}
            </span>
          }
        >
          {whyFailed(failed)}
        </Notice>
      )}
      {held && isHeld && (
        <Notice
          title={held.title}
          bad={newest?.state === "unsure"}
          action={
            <span className="mt-1.5 flex flex-wrap gap-2">
              {card.conversationUrl && <ConversationLink url={card.conversationUrl} label="Ver conversa" className={small} />}
              {held.free && <Another onClick={() => setLooked(newest?.id)}>Já conferi, enviar outra</Another>}
            </span>
          }
        >
          {held.text}
        </Notice>
      )}
      <div className="grid gap-0.5 rounded-[10px] bg-[#e9f1e6] px-[13px] py-[11px] text-sm ring-[#28492f]/25 hover:ring-1 has-[textarea:focus-visible]:ring-[3px] has-[textarea:focus-visible]:ring-ring/50">
        <label htmlFor={field} className="sr-only">
          Mensagem
        </label>
          <textarea
            id={field}
            value={text}
            onChange={(event) => setTyped(event.target.value)}
            maxLength={longestMessage}
            rows={3}
            aria-describedby={link ? `${field}-link` : undefined}
            className="field-sizing-content min-h-0 w-full min-w-0 resize-none bg-transparent text-base break-words outline-none lg:text-sm"
          />
        {link && (
          <p id={`${field}-link`} className="break-all text-muted-foreground">
            {shortLink(link)}
          </p>
        )}
      </div>
      {isUnfinished ? <Hint>{channel === "email" ? "Escreva a mensagem antes de enviar por email." : "Escreva a mensagem antes de enviar."}</Hint> : sentBefore && <Hint>{sentBefore}</Hint>}
      <SaveError error={error} />
      <MainPlace>
        <span ref={setWhole} className="flex min-w-0 flex-1">
          <Ways card={card} link={link} channel={channel} onChoose={setWanted} width={() => whole?.offsetWidth} large>
            <Button
              className="h-11 min-w-0 flex-1 px-1 lg:h-[42px]"
              disabled={saving || !text.trim() || isUnfinished || isHeld}
              onClick={() => void send()}
            >
              <Icon className="max-lg:hidden" />
              <span className="truncate">{saving ? "Enviando…" : isOther ? "Abrir o WhatsApp comum" : `Enviar para ${isChat ? formatPhone(whatsapp) : email}`}</span>
            </Button>
          </Ways>
        </span>
      </MainPlace>
    </>
  );
}
