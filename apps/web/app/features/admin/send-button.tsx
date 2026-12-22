import { type BoardCard, formatPhone, whatsappUrl } from "@romantize/core";
import { ChevronDown, Copy, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { CardMenu, type MenuItem } from "./card-menu";
import { mailUrl, type Message, talkOf } from "./card-words";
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

const outside = { target: "_blank", rel: "noreferrer" } as const;

/** Where a message goes: the WhatsApp of whoever has one, or the email. Null when there is neither. */
const urlOf = ({ whatsapp, email }: BoardCard, message: Message) =>
  whatsapp ? whatsappUrl(whatsapp, message.text) : email ? mailUrl(email, message) : null;

interface SendProps {
  card: BoardCard;
  message: Message;
  label: string;
  /** In the dialog, where there is room for the number. */
  large?: boolean;
}

/** Opens the conversation with the text ready. The arrow has the other ways. */
export function SendButton({ card, message, label, large }: SendProps) {
  const url = urlOf(card, message);
  const { whatsapp, email } = card;
  const { link } = message;
  if (!url) return null;
  const others: MenuItem[] = [];
  if (whatsapp && email) {
    others.push(
      { key: "whatsapp", icon: <MessageCircle />, title: "WhatsApp", detail: formatPhone(whatsapp), href: url },
      { key: "email", icon: <Mail />, title: "Email", detail: email, href: mailUrl(email, message) },
    );
  }
  if (link && (whatsapp || large)) {
    others.push({ key: "copy", icon: <Copy />, title: "Copiar o link", onSelect: () => void copyText(link, "Link copiado.") });
  }
  const size = large ? "h-11 lg:h-[42px]" : "h-11 lg:h-[34px]";
  return (
    <span className="flex max-w-full flex-[1_0_auto]">
      <Button asChild className={cn(size, "min-w-0 flex-1 rounded-r-none px-1", others.length === 0 && "rounded-r-md")}>
        <a href={url} {...outside}>
          {large && (whatsapp ? <MessageCircle /> : <Mail />)}
          <span className="truncate">{label}</span>
        </a>
      </Button>
      {others.length > 0 && (
        <CardMenu title="Enviar de outro jeito" items={others}>
          <Button aria-label="Enviar de outro jeito" className={cn(size, "w-11 rounded-l-none border-l border-white/30 px-0", !large && "lg:w-8")}>
            <ChevronDown />
          </Button>
        </CardMenu>
      )}
    </span>
  );
}

/** Starts a conversation about the purchase. */
export function TalkButton({ card, message = talkOf(card), label, className }: { card: BoardCard; message?: Message; label?: string; className?: string }) {
  const url = urlOf(card, message);
  if (!url) return null;
  const words = card.whatsapp ? "Escrever no WhatsApp" : "Escrever um email";
  return (
    <Button asChild variant="outline" className={cn("border-input bg-card", className)}>
      <a href={url} {...outside} aria-label={label ? undefined : words} title={label ? undefined : words}>
        {card.whatsapp ? <MessageCircle /> : <Mail />}
        {label}
      </a>
    </Button>
  );
}
