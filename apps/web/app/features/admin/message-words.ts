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
    undelivered: `A transportadora não conseguiu entregar o pedido ${number}. Podemos conferir o endereço?`,
  };
  return texts[kind] ?? `Sobre o seu pedido ${number} na Romantize:`;
}

/** The message that fits a purchase now, ready to be sent or changed. */
export function messageOf(card: BoardCard, kind: MessageKind = messageKind(card)): Message {
  const hello = card.name ? `Olá, ${card.name.split(" ")[0]}!` : "Olá!";
  return { kind, text: `${hello} ${textOf(card, kind)}`, link: messageLink(card, kind) };
}

/** `loja.com/venda/…`: the id and the key say nothing to a person. */
export const shortLink = (link: string) => link.replace(/^https?:\/\/([^/\s]+\/[^/\s]+\/)\S+$/, "$1…");

export const channelNames = { whatsapp: "WhatsApp", crm: "WhatsApp", email: "email" } as const;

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
    unsure: `${by}: não sabemos se saiu`,
  };
  return `${name} ${ends[state]}`;
}

/** When the same message last went, for whoever is about to send it again. The CRM may have sent the link by itself. */
export function lastSent(card: BoardCard, messages: TeamMessage[], kind: MessageKind, now: Date) {
  const last = messages.find((message) => message.kind === kind && (message.state === "sent" || message.state === "waiting"));
  const byCrm = kind === "link" && card.kind === "sale" ? card.crmSentAt : null;
  if (byCrm && (!last || byCrm > last.at)) return `Já enviada ${whenTime(byCrm, now)}, pelo CRM.`;
  return last ? `Já enviada ${whenTime(last.at, now)}, por ${channelNames[last.channel]}.` : null;
}

/** Whether a link that the CRM says that it sent is one that the store asked for, which is told already. */
export const isOwnLink = (sentAt: string, messages: TeamMessage[]) =>
  messages.some(({ channel, kind, state, at }) => {
    const after = Date.parse(sentAt) - Date.parse(at);
    // The clocks may differ, and the message waits for a while in the queue.
    return channel === "crm" && kind === "link" && state !== "failed" && Math.abs(after) < 16 * 60_000;
  });

const reasons = new Map(Object.entries({
  not_ready: "O CRM ainda não envia mensagens pela loja.",
  busy: "O CRM recebeu pedidos demais. Espere um minuto e tente de novo.",
  unavailable: "O CRM está fora do ar agora.",
  store_changed: "O CRM está conectado a outra loja. Veja a página Integração.",
  store_unavailable: "O CRM não conseguiu ler a loja agora.",
  store_off: "A loja está desligada no CRM.",
  whatsapp_disconnected: "O WhatsApp da loja está desconectado no CRM.",
  no_whatsapp: "O CRM não achou o WhatsApp do cliente.",
  not_on_whatsapp: "Este número não tem WhatsApp.",
  lookup_limit: "O CRM já consultou todos os números novos que podia hoje.",
  lookup_failed: "O CRM não conseguiu conferir este número agora.",
  test_number_only: "Em teste, o CRM só escreve para os números da lista dele.",
  ambiguous_contact: "Mais de um contato tem este número no CRM. Junte os dois por lá.",
  expired: "Ela ficou 10 minutos na fila do CRM, e passou do prazo.",
  send_error: "O WhatsApp não aceitou a mensagem.",
}));

/** Why a message by the CRM did not leave: what the CRM wrote about it, or what its code means. */
export function whyFailed({ problem, said }: Pick<TeamMessage, "problem" | "said">) {
  const status = /^status_(\d+)$/.exec(problem)?.[1];
  if (status) return `O CRM não aceitou o pedido da loja (resposta ${status}). Veja a página Integração.`;
  return said || (reasons.get(problem) ?? "O CRM não disse por quê.");
}

export interface Held {
  title: string;
  text: string;
  /** Whether another one can be written, by whoever looked at the conversation. */
  free: boolean;
}

/** What to do about the last message while nobody knows if it left. Null when it holds nothing. */
export function heldBy(messages: TeamMessage[], hasConversation: boolean, now: Date): Held | null {
  const last = messages[0];
  if (!last?.freeAt) return null;
  const free = Date.parse(last.freeAt) <= now.getTime();
  const look = hasConversation ? "Veja na conversa" : "Veja no CRM";
  if (last.state === "waiting") {
    return {
      title: "A mensagem ainda está saindo",
      text: free ? `${look} se ela chegou, antes de enviar outra.` : `Ela está na fila do CRM. Se não sair, dá para enviar outra a partir das ${timeOf(new Date(last.freeAt))}.`,
      free,
    };
  }
  return {
    title: "Não sabemos se a mensagem saiu",
    text: free
      ? `O CRM não confirmou. ${look} antes de enviar outra, para o cliente não receber duas.`
      : `O CRM não respondeu, e a loja está perguntando de novo. Ela ainda pode sair: outra, só a partir das ${timeOf(new Date(last.freeAt))}.`,
    free,
  };
}
