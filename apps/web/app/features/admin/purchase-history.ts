import type { LogEntry, TeamOrder, TeamSaleDetail } from "@romantize/core";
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

const newestFirst = (moments: Moment[]) => moments.sort((a, b) => b.at.localeCompare(a.at));

/** What happened with an order, the newest first: what the team did, and what came by itself. */
export function orderMoments({ card, createdAt, paidAt, sentAt, deliveredAt, history }: TeamOrder): Moment[] {
  const did = (field: string) => history.some(({ changes }) => changes.some((change) => change.field === field && change.to !== false));
  const moments = ofTeam(history, "order");
  const add = (at: string | null, text: string) => at && moments.push({ at: new Date(at).toISOString(), text, by: null });
  if (card.sale) add(card.sale.createdAt, "Venda ganha no CRM");
  add(createdAt, card.sale ? "Cliente completou os dados" : "Pedido feito no site");
  add(paidAt, "Pagamento confirmado");
  if (!did("sent")) add(sentAt, "Pacote postado");
  if (!did("delivered")) add(deliveredAt, card.pickup ? "Pedido retirado" : "Pedido entregue");
  if (!did("gaveUp")) add(card.askedAt, "Cliente pediu para cancelar");
  return newestFirst(moments);
}

export function saleMoments({ card, history }: TeamSaleDetail): Moment[] {
  return newestFirst([...ofTeam(history, "sale"), { at: card.createdAt, text: "Venda ganha no CRM", by: null }]);
}
