import type { BoardSale } from "./board.ts";
import type { TeamMessage } from "./messages.ts";
import type { LogEntry } from "./panel.ts";
import type { KnownBuyer } from "./sale-requests.ts";
import type { Order, OrderAccess } from "./store.ts";

/** Where a sale won in superbaileys is. `ordered`: it was paid, and its order goes on by itself. */
export type SaleState = "waiting" | "paying" | "ordered" | "canceled";

/** Why a sale needs a person. */
export type SaleProblem = "sold_out" | "not_for_sale" | "link_expired" | "changed_after_order" | "refund_due";

export interface AgreedItem {
  sizeId: string;
  name: string;
  size: string;
  /** What was agreed, whatever the site charges now. */
  priceCents: number;
  quantity: number;
}

/** Answer of `GET /api/sales/:id`, for whoever has the link. */
export interface AgreedSale {
  state: SaleState;
  problem: SaleProblem | null;
  items: AgreedItem[];
  itemsCents: number;
  discountCents: number;
  /** Null: the customer chooses the shipping and pays its price. */
  shippingCents: number | null;
  /** The money was received already, so nothing is paid on the site. */
  received: boolean;
  /** Whether it can be collected. Not when its shipping was paid already. */
  pickup: boolean;
  /** What is known of who buys. Empty text where nothing is. */
  name: string;
  whatsapp: string;
  email: string;
  /** What the team already knows of who buys, to be filled in. Null when nothing is. */
  known: KnownBuyer | null;
  /** The order that is being paid, or that was. */
  order: OrderAccess | null;
}

/** What superbaileys is told about a sale. */
export interface SaleAnswer {
  id: string;
  version: number;
  state: SaleState;
  /** A newer version waits for a payment to end. */
  pending: boolean;
  link: string;
  order: Order["number"] | null;
  received: boolean;
  itemsCents: number;
  discountCents: number;
  problem: SaleProblem | null;
}

/** A sale for the team. */
export interface TeamSale extends Omit<SaleAnswer, "id" | "version"> {
  id: string;
  /** Its id in superbaileys. */
  externalId: string;
  test: boolean;
  /** ISO 8601. */
  createdAt: string;
  name: string;
  /** Digits only, or empty. */
  whatsapp: string;
  email: string;
  items: AgreedItem[];
  /** Null: the customer chooses and pays. */
  shippingCents: number | null;
  /** Until when its prices and its link hold, in ISO 8601. */
  linkUntil: string;
  /** Its customer asked to be erased. */
  erased: boolean;
  /** The last one that came, also while it waits for a payment to end. */
  version: number;
  /** What the CRM can be asked about it now. */
  can: { edit: boolean; lose: boolean };
}

/** Answer of `GET /api/admin/sales/:id`. */
export interface TeamSaleDetail {
  card: BoardSale;
  history: LogEntry[];
  messages: TeamMessage[];
}
