import type { TeamShipment } from "./panel.ts";
import type { RequestCard, SaleRequest } from "./sale-requests.ts";
import type { TeamSale } from "./sales.ts";
import type { Order, OrderStage, OrderStatus } from "./store.ts";

/** The columns of "Pedidos", in the order they are shown. */
export const boardColumns = ["customer", "paid", "preparing", "sent", "done", "canceling"] as const;

/** Where a purchase is, computed from its dates and never stored. */
export type BoardColumn = (typeof boardColumns)[number];

export interface BoardPlace {
  /** Null for one that is only in the list. */
  column: BoardColumn | null;
  /** Something in it does not go on without a person looking. */
  alert: boolean;
}

/** How the team talks with the customer of a purchase. */
export interface BoardTalk {
  /** Whether a WhatsApp message leaves by the CRM, or is sent by the person in their own WhatsApp. */
  whatsappBy: "crm" | "app";
  /** Where the conversation is, in the CRM. */
  conversationUrl: string | null;
  /** How the last message went, while it was by the CRM and what it is about was not done. */
  crmTrouble: "failed" | "unsure" | null;
}

/** An order as the board and the list show it. It never has the CPF. */
export interface BoardOrder extends BoardPlace, BoardTalk {
  kind: "order";
  id: string;
  number: number;
  test: boolean;
  /** ISO 8601, as every other time here. */
  createdAt: string;
  name: string;
  /** Digits only, or empty. */
  whatsapp: string;
  email: string;
  items: Pick<Order["items"][number], "name" | "size" | "quantity">[];
  totalCents: number;
  pickup: boolean;
  /** In lines, as on an envelope. None for a pickup. */
  address: string[];
  status: OrderStatus;
  stage: OrderStage | null;
  /** When the customer asked to cancel it, while the team did not decide. */
  askedAt: string | null;
  /** Whether a parcel ever left, or the order was handed over. */
  wasSent: boolean;
  /** Of an order that was canceled: its parcel or its label did not come back. */
  parcelOut: boolean;
  /** Of an order that was canceled: someone has to return the money, or say that they did. */
  refundByHand: boolean;
  /** Of an order that was canceled: the gateway did not return the money in a day. */
  refundLate: boolean;
  refundCents: number | null;
  /** Null for an order that was never paid. */
  invoiceIssued: boolean | null;
  /** Paid when the units had ended. */
  stockShort: boolean;
  /** Somebody started to prepare it. A pickup that is taken back returns there. */
  prepared: boolean;
  /** The day it has to leave by, as `2026-12-31`. Null once it left, or without a time of preparation. */
  dueDay: string | null;
  /** That day is over. */
  late: boolean;
  deliveredAt: string | null;
  /** Until when an unpaid order is reserved. */
  expiresAt: string;
  /** Null when it can no longer be paid, or while a card is in review. */
  payLink: string | null;
  /** Where its customer follows it, while it is on its way. */
  trackLink: string | null;
  /** When the last email about it did not leave, and nothing was sent after. */
  emailFailedAt: string | null;
  /** A card is in review, so nothing else can be paid. */
  checking: boolean;
  shipment: TeamShipment | null;
  /** The sale of the CRM it came from. `changed`: it changed there after it was paid, and nobody checked that. */
  sale: { id: string; externalId: string; createdAt: string; changed: boolean; version: number } | null;
}

/** A sale of the CRM that no order paid. */
export interface BoardSale extends BoardPlace, BoardTalk, TeamSale {
  kind: "sale";
  /** When its link last went to whoever its customer still is. */
  linkSentAt: string | null;
  /** When the CRM says that it sent the link to its customer. `linkSentAt` already counts it. */
  crmSentAt: string | null;
  /** What was asked of the CRM about it, while that has no end or was refused. */
  request: SaleRequest | null;
  /** Who was typed, when the CRM has somebody else in the sale and nobody said if they are the same person. */
  typed: { name: string; whatsapp: string; email: string } | null;
  /** It was received with everything that an order needs, so its order is about to be made. */
  completes: boolean;
  /** When the last email about it did not leave, and nothing was sent after. */
  emailFailedAt: string | null;
}

export type BoardCard = BoardOrder | BoardSale;

export const boardFilters = ["all", "problem", "site", "crm", "pickup"] as const;
export type BoardFilter = (typeof boardFilters)[number];

/** Answer of `GET /api/admin/board?show=`. */
export interface Board {
  /** At most `mostCards` of each column. */
  cards: BoardCard[];
  /** Of everything in each column. */
  counts: Record<BoardColumn, number>;
  /** How many of the board need someone to look at them, whatever is shown. */
  problems: number;
  /** How many purchases wait for the team, whatever is shown. */
  waiting: number;
  /** The purchases that the CRM did not confirm yet. They are in the counts and in the problems. */
  requests: RequestCard[];
  /** Whether the CRM is asked for sales, so that they can be made and changed here. */
  asks: boolean;
}

/** How many cards of a column the board brings. */
export const mostCards = 200;

export const listFilters = [...boardFilters, "todo", "done", "canceled", "unpaid"] as const;
export type ListFilter = (typeof listFilters)[number];

/** Answer of `GET /api/admin/board/list?show=&q=&after=`, the newest first. */
export interface BoardList {
  cards: BoardCard[];
  more: boolean;
  /** The purchases that the CRM did not confirm yet, only with the first page. */
  requests: RequestCard[];
  /** The same as in the board. */
  asks: boolean;
}
