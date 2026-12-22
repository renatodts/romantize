import { type BoardCard, formatPhone, type MessageChannel } from "@romantize/core";
import { ChevronDown, Copy, ExternalLink, Mail, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { CardMenu, type MenuItem } from "./card-menu";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";

export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("O navegador não deixou copiar.");
  }
}

/** How a message goes by WhatsApp. */
export const chatOf = ({ whatsappBy }: BoardCard): MessageChannel => (whatsappBy === "crm" ? "crm" : "whatsapp");

interface WaysProps {
  card: BoardCard;
  /** What the message takes, to be copied alone. */
  link: string | null;
  /** The one that the button uses. */
  channel: MessageChannel;
  onChoose: (channel: MessageChannel) => void;
  width?: () => number | undefined;
  /** In the dialog. */
  large?: boolean;
  /** The button that sends. */
  children: ReactNode;
}

/** A button that sends a message, and the arrow beside it with the other ways. */
export function Ways({ card, link, channel, onChoose, width, large, children }: WaysProps) {
  const { whatsapp, email } = card;
  const chat = chatOf(card);
  const items: MenuItem[] = [];
  if (whatsapp && email) {
    items.push(
      {
        key: "whatsapp",
        icon: <MessageCircle />,
        title: "WhatsApp",
        detail: `${formatPhone(whatsapp)}${chat === "crm" ? ", pelo CRM" : ""}`,
        usual: channel === chat,
        onSelect: () => onChoose(chat),
      },
      {
        key: "email",
        icon: <Mail />,
        title: "Email",
        detail: `${email}, pela loja`,
        usual: channel === "email",
        onSelect: () => onChoose("email"),
      },
    );
  }
  if (link) items.push({ key: "copy", icon: <Copy />, title: "Copiar o link", onSelect: () => void copyText(link, "Link copiado.") });
  if (items.length === 0) return children;
  return (
    <span className="flex min-w-0 flex-1 [&>button:first-child]:rounded-r-none">
      {children}
      <CardMenu title="Enviar de outro jeito" items={items} width={width}>
        <Button
          aria-label="Enviar de outro jeito"
          className={cn("h-11 w-11 shrink-0 rounded-l-none border-l border-white/30 px-0", large ? "lg:h-[42px]" : "lg:h-[34px] lg:w-8")}
        >
          <ChevronDown />
        </Button>
      </CardMenu>
    </span>
  );
}

/** Starts a conversation about the purchase. Nothing where there is nowhere to write to. */
export function TalkButton({ card, onWrite, label, className }: { card: BoardCard; onWrite: () => void; label?: string; className?: string }) {
  if (!card.whatsapp && !card.email) return null;
  const words = "Escrever para o cliente";
  return (
    <Button
      variant="outline"
      className={cn("border-input bg-card", className)}
      aria-label={label ? undefined : words}
      title={label ? undefined : words}
      onClick={onWrite}
    >
      {card.whatsapp ? <MessageCircle /> : <Mail />}
      {label}
    </Button>
  );
}

/** Opens the conversation with the customer, in the CRM. */
export function ConversationLink({ url, label, className }: { url: string; label: string; className?: string }) {
  return (
    <Button asChild variant="outline" className={cn("border-input bg-card", className)}>
      <a href={url} target="_blank" rel="noreferrer">
        <ExternalLink /> {label}
      </a>
    </Button>
  );
}
