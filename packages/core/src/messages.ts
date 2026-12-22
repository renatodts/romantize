import type { BoardCard } from "./board.ts";

/** What a message to a customer is about. `talk` only starts a conversation. */
export type MessageKind = "link" | "pay" | "expired" | "pickup" | "sent" | "undelivered" | "talk";

/** `whatsapp` opens it for the person to send. `crm` sends it, by the number of the store. */
export const messageChannels = ["whatsapp", "email", "crm"] as const;
export type MessageChannel = (typeof messageChannels)[number];

/**
 * `failed`: it did not leave in time, and never will. `held`: a test store writes only to the team. `dropped`: what it
 * asked for was done before it left. `unsure`: it went to the CRM, and nobody knows if it left from there. One by
 * WhatsApp is `sent` once WhatsApp was opened, which is all that is known.
 */
export type MessageState = "waiting" | "sent" | "failed" | "held" | "dropped" | "unsure";

/** A message that someone of the team sent about a purchase. */
export interface TeamMessage {
  id: string;
  kind: MessageKind;
  channel: MessageChannel;
  state: MessageState;
  at: string;
  by: string;
  /** Why one by the CRM did not leave: a code, and what the CRM wrote about it. Both may be empty. */
  problem: string;
  said: string;
  /**
   * Of one by the CRM that may still leave, or have left: when it surely no longer can, and whoever looked at the
   * conversation may write another. Null when it holds nothing.
   */
  freeAt: string | null;
}

/** Body of `POST /api/admin/orders/:number/messages` and `/api/admin/sales/:id/messages`. */
export interface MessageForm {
  /** Chosen by the page, so that a repeated request never writes twice. */
  id: string;
  kind: MessageKind;
  channel: MessageChannel;
  /** Without the link, which the store adds. */
  text: string;
  /** The last message, when nobody knows if it left and the person looked at the conversation. */
  despite?: string;
}

export const longestMessage = 2000;

/** The message that fits a purchase as it is now. The API accepts only this one, or `talk`. */
export function messageKind(card: BoardCard): MessageKind {
  if (card.kind === "sale") return card.state === "waiting" && !card.problem && !card.erased ? "link" : "talk";
  if (card.askedAt) return "talk";
  if (card.payLink) return "pay";
  if (card.status === "expired" && card.column) return "expired";
  if (card.stage === "preparing" && card.pickup) return "pickup";
  if (card.stage === "sent" || card.stage === "undelivered") return card.stage;
  return "talk";
}

/** The text and the link, as they go to WhatsApp. */
export const wholeText = (text: string, link: string | null) => (link ? `${text.trim()}\n${link}` : text.trim());

/** What a message takes its customer to, after its text. */
export function messageLink(card: BoardCard, kind: MessageKind) {
  if (card.kind === "sale") return kind === "link" ? card.link : null;
  if (kind === "pay") return card.payLink;
  return kind === "sent" ? card.trackLink : null;
}
