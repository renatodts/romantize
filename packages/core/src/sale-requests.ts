import type { BoardPlace } from "./board.ts";
import type { AgreedItem } from "./sales.ts";
import type { Address, BagItem, CustomerForm, Delivery, Sale } from "./store.ts";

/** The most that a discount takes from the candles. A wrong number costs no more than this. */
export const mostDiscount = 0.5;

/** Body of `POST /api/admin/sales` and `/api/admin/sales/:id/change`. Texts as they were typed, and empty where unknown. */
export interface SaleForm extends CustomerForm {
  /** Chosen by the page, so that a repeated request never makes two sales. */
  id: string;
  /** Of a contact chosen among the known ones. */
  contactId: string | null;
  delivery: Delivery;
  /** The way to send that was chosen, or empty. */
  shippingId: string;
  items: BagItem[];
  discountCents: number;
  /** Null: the customer chooses and pays. */
  shippingCents: number | null;
  /** The money already came, without the site. Never in a change. */
  received: boolean;
  /** What the form showed. It is refused when it is no longer so. */
  totalCents: number;
  /** Of a change: the version of the sale that was on the screen. */
  version?: number;
  /** A refused request that this one corrects, and takes the place of. */
  replaces?: string;
}

/** What a sale costs, with what is not known yet left out. */
export const saleTotal = (items: Pick<AgreedItem, "priceCents" | "quantity">[], discountCents: number, shippingCents: number | null) =>
  items.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0) - discountCents + (shippingCents ?? 0);

/** What the CRM was asked about a sale: to make it, to change it, or to give it up. */
export type SaleRequestKind = "create" | "change" | "lose";

/** `asking`: no answer yet. `told`: given up there, and the sale is about to leave. `refused`: the team has to look. */
export interface SaleRequest {
  id: string;
  kind: SaleRequestKind;
  state: "asking" | "told" | "refused";
  /** A try had no answer, so it may have been done. */
  inDoubt: boolean;
  /** Why it did not go: a code, and what the CRM wrote about it. Both may be empty. */
  problem: string;
  said: string;
  by: string;
  createdAt: string;
}

/** A purchase that the CRM did not confirm yet, which is no sale. */
export interface RequestCard extends BoardPlace {
  kind: "request";
  id: string;
  test: boolean;
  createdAt: string;
  name: string;
  /** Digits only, or empty. */
  whatsapp: string;
  email: string;
  items: AgreedItem[];
  itemsCents: number;
  discountCents: number;
  shippingCents: number | null;
  received: boolean;
  request: SaleRequest;
}

/** Answer of the requests about a sale. */
export interface AskedSale {
  state: "done" | "waiting" | "refused";
  /** Of a refused one: it stays on the board, to be corrected. The others are forgotten, since the form is still open. */
  kept: boolean;
  /** Of the request. */
  id: string;
  /** The sale, by its id here, once there is one. */
  sale: string | null;
  problem: string;
  said: string;
}

/** What is known of who buys, for the page of the link. Texts are empty where nothing is. */
export interface KnownBuyer extends Address {
  /** Such as `•••.982.247-••`, or empty. */
  cpfHint: string;
  delivery: Delivery;
  shippingId: string;
}

export interface SaleCandle {
  sizeId: string;
  name: string;
  size: string;
  priceCents: number;
  sale: Sale;
  /** Null: made to order, so it never runs out. */
  available: number | null;
}

/** Answer of `GET /api/admin/sales/form?sale=&request=`. */
export interface SaleFormStart {
  /** Every candle for sale, and those of the sale, at the price that a change keeps. */
  candles: SaleCandle[];
  /** Whether a customer may come for the candles. */
  pickup: boolean;
  /** Whether a WhatsApp message leaves by the CRM, or by the WhatsApp of each person. */
  whatsappBy: "crm" | "app";
  test: boolean;
  /** What the form starts with. Null for a new one. */
  known: (Omit<SaleForm, "id" | "totalCents" | "replaces" | "items"> & { items: AgreedItem[] }) | null;
}
