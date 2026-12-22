import type { LogEntry, TeamMessage, TeamOrder, TeamSaleDetail } from "@romantize/core";
import { describeSent, isOwnLink } from "./message-words.ts";
import { describeChange } from "./words.ts";

export interface Moment {
  at: string;
  text: string;
  /** Who of the team did it. */
  by: string | null;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ofTeam = (entries: LogEntry[], area: "order" | "sale"): Moment[] =>
  entries.map(({ at, by, changes }) => ({ at, by, text: capital(changes.map((change) => describeChange(change, area)).join(", ")) }));

const ofMessages = (messages: TeamMessage[]): Moment[] => messages.map((message) => ({ at: message.at, by: message.by, text: describeSent(message) }));

const newestFirst = (moments: Moment[]) => moments.sort((a, b) => b.at.localeCompare(a.at));

/** What happened with an order, the newest first: what the team did, and what came by itself. */
export function orderMoments({ card, createdAt, paidAt, sentAt, deliveredAt, history, messages }: TeamOrder): Moment[] {
  const did = (field: string) => history.some(({ changes }) => changes.some((change) => change.field === field && change.to !== false));
  const moments = [...ofTeam(history, "order"), ...ofMessages(messages)];
  const add = (at: string | null, text: string) => at && moments.push({ at: new Date(at).toISOString(), text, by: null });
  if (card.sale) add(card.sale.createdAt, "Venda ganha no CRM");
  add(createdAt, card.sale ? "Cliente completou os dados" : "Pedido feito no site");
  add(paidAt, "Pagamento confirmado");
  if (!did("sent")) add(sentAt, "Pacote postado");
  if (!did("delivered")) add(deliveredAt, card.pickup ? "Pedido retirado" : "Pedido entregue");
  if (!did("gaveUp")) add(card.askedAt, "Cliente pediu para cancelar");
  return newestFirst(moments);
}

export function saleMoments({ card, history, messages }: TeamSaleDetail): Moment[] {
  const { crmSentAt } = card;
  // One made here is told by who made it.
  const isMadeHere = history.some(({ changes }) => changes.some(({ field }) => field === "created"));
  const won = isMadeHere ? [] : [{ at: card.createdAt, text: "Venda ganha no CRM", by: null }];
  const byCrm = crmSentAt && !isOwnLink(crmSentAt, messages) ? [{ at: crmSentAt, text: "Link enviado pelo CRM", by: null }] : [];
  return newestFirst([...ofTeam(history, "sale"), ...ofMessages(messages), ...byCrm, ...won]);
}
