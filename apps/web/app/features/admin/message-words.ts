import { type BoardCard, type MessageKind, messageKind, messageLink, type TeamMessage } from "@romantize/core";
import { timeOf, whenTime } from "./card-words.ts";

export interface Message {
  kind: MessageKind;
  /** What the team can change before it goes. */
  text: string;
  /** What goes after the text, and cannot be changed. */
  link: string | null;
}

function textOf(card: BoardCard, kind: MessageKind) {
  if (card.kind === "sale") {
    if (kind !== "link") return "Sobre a sua compra na Romantize:";
    return card.received
      ? "Recebemos o seu pagamento. Complete os dados da entrega por aqui:"
      : "Aqui está a sua compra na Romantize. Confira, complete os seus dados e pague por aqui:";
  }
  const { number } = card;
  const texts: Partial<Record<MessageKind, string>> = {
    pay: `Seu pedido ${number} está reservado até as ${timeOf(new Date(card.expiresAt)).replace(":", "h")}. Para pagar, é só abrir este link:`,
    expired: `O tempo para pagar o seu pedido ${number} na Romantize acabou. Ainda quer as velas? É só responder aqui que a gente ajuda.`,
    pickup: `Seu pedido ${number} está pronto. Qual dia e horário ficam bons para retirar?`,
    sent: `Seu pedido ${number} está a caminho. Acompanhe por aqui:`,
    undelivered: `A transportadora não conseguiu entregar o seu pedido ${number}. Podemos conferir o endereço?`,
  };
  return texts[kind] ?? `Sobre o seu pedido ${number} na Romantize:`;
}

/** The message that fits a purchase now, ready to be sent or changed. */
export function messageOf(card: BoardCard, kind: MessageKind = messageKind(card)): Message {
  const hello = card.name ? `Olá, ${card.name.split(" ")[0]}!` : "Olá!";
  return { kind, text: `${hello} ${textOf(card, kind)}`, link: messageLink(card, kind) };
}

/** The text and the link, as they go to WhatsApp. */
export const wholeText = (text: string, link: string | null) => (link ? `${text.trim()}\n${link}` : text.trim());

/** `loja.com/venda/…`: the id and the key say nothing to a person. */
export const shortLink = (link: string) => link.replace(/^https?:\/\/([^/\s]+\/[^/\s]+\/)\S+$/, "$1…");

export const channelNames = { whatsapp: "WhatsApp", email: "email" } as const;

const names: Record<MessageKind, [name: string, sent: string]> = {
  link: ["Link", "enviado"],
  pay: ["Lembrete", "enviado"],
  expired: ["Mensagem", "enviada"],
  pickup: ["Aviso de retirada", "enviado"],
  sent: ["Rastreio", "enviado"],
  undelivered: ["Mensagem sobre a entrega", "enviada"],
  talk: ["Mensagem", "enviada"],
};

/** `Link enviado por WhatsApp`, or what happened with it instead. */
export function describeSent({ kind, channel, state }: Pick<TeamMessage, "kind" | "channel" | "state">) {
  const [name, sent] = names[kind];
  const by = `por ${channelNames[channel]}`;
  const ends: Record<TeamMessage["state"], string> = {
    sent: `${sent} ${by}`,
    waiting: `saindo ${by}`,
    failed: `${by} não saiu`,
    held: `${by} não saiu: a loja em teste só escreve para a equipe`,
    dropped: `${by} não precisou sair`,
  };
  return `${name} ${ends[state]}`;
}

/** When the same message last went, for whoever is about to send it again. */
export function lastSent(messages: TeamMessage[], kind: MessageKind, now: Date) {
  const last = messages.find((message) => message.kind === kind && (message.state === "sent" || message.state === "waiting"));
  return last ? `Já enviada ${whenTime(last.at, now)}, por ${channelNames[last.channel]}.` : null;
}
