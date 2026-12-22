/** Whether a size can be bought on the site. `off`: something is missing, or the store is closed. */
export type Sale = "open" | "sold_out" | "off";

/** Answer of `GET /api/cep/:cep`. A town with one CEP has no street or district. */
export interface CepAddress {
  street: string;
  district: string;
  city: string;
  state: string;
}

export interface ShippingOption {
  id: string;
  name: string;
  priceCents: number;
  /** Working days until it arrives, the preparation included. */
  days: number;
}

/** The most a customer can buy at once: different sizes, and units of each. */
export const bagLimits = { sizes: 20, units: 10 };

export interface BagItem {
  sizeId: string;
  quantity: number;
}

/** Answer of `POST /api/shipping/quotes`, the cheapest option first. */
export interface ShippingQuote {
  itemsCents: number;
  options: ShippingOption[];
}

export const customerFields = [
  "name",
  "email",
  "whatsapp",
  "cpf",
  "cep",
  "street",
  "number",
  "complement",
  "district",
  "city",
  "state",
] as const;

export type CustomerField = (typeof customerFields)[number];

/** What the customer types, as it was typed. */
export type CustomerForm = Record<CustomerField, string>;

export const addressFields = ["cep", "street", "number", "complement", "district", "city", "state"] as const;

export type AddressField = (typeof addressFields)[number];

export type Address = Record<AddressField, string>;

/** `pickup`: the customer comes for it, in Florianópolis. */
export type Delivery = "carrier" | "pickup";

export const cardTypes = ["credit_card", "debit_card", "prepaid_card"] as const;

export type CardType = (typeof cardTypes)[number];

/** Where the simulated form has a choice in the place of a card. */
export const simulatedCards = ["simulated-approved", "simulated-refused", "simulated-review"] as const;

export const mostInstallments = 12;

/** How the order page asks for a card: Mercado Pago's own form, or a simulated one when there is no key. */
export interface Cards {
  publicKey: string | null;
}

/** Body of `POST /api/orders/:number/card`. The card's number stays in the gateway's form. */
export interface CardForm {
  token: string;
  method: string;
  type: CardType;
  installments: number;
}

/** Body of `POST /api/orders`. */
export interface OrderForm extends CustomerForm {
  /** A new UUID for each different order. The same one, sent again, answers with the same order. */
  requestKey: string;
  items: BagItem[];
  delivery: Delivery;
  /** Empty for a pickup, as the address is. */
  shippingId: string;
  /** What to start with. It can change on the page of the order. */
  payment: "pix" | "card";
  /** To be kept in the account that is signed in, whose email the order must have. */
  account?: boolean;
  /** To add to that account what it does not have yet: the address, the WhatsApp and the CPF. */
  remember?: boolean;
  /** What the page showed. The order is refused when it is no longer so. */
  expected: { itemsCents: number; discountCents?: number; shippingCents: number };
}

/** The way to an order: `/pedidos/<number>#<key>`. */
export interface OrderAccess {
  number: number;
  key: string;
}

export type OrderStatus = "awaiting_payment" | "paid" | "expired" | "canceled";

/** Where a paid order is. `undelivered`: the carrier could not deliver it. */
export type OrderStage = "paid" | "preparing" | "sent" | "undelivered" | "delivered";

/** `outside`: the money was received before, without the site, and the team returns it by hand. */
export type PaidBy = "pix" | "card" | "outside";

export interface OrderCard {
  state: "checking" | "refused" | "paid";
  installments: number;
  /** With the interest, once it is known. */
  chargedCents: number | null;
  /** The gateway's code for a refusal, or `not_made` when the charge never got there. */
  problem: string | null;
}

/** Answer of `GET /api/orders/:number`. */
export interface Order {
  number: number;
  /** Made in the test store: nothing is charged or sent. */
  test: boolean;
  status: OrderStatus;
  /** Null unless the order is paid. */
  stage: OrderStage | null;
  name: string;
  email: string;
  items: { name: string; size: string; priceCents: number; quantity: number }[];
  itemsCents: number;
  /** Agreed on WhatsApp, for all of the order. */
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  /** Collected in Florianópolis, at a place and time agreed on WhatsApp. */
  pickup: boolean;
  shipping: { name: string; days: number };
  /** In lines, as on an envelope. None for a pickup. */
  address: string[];
  /** Once it is sent. `code` is empty when there is none, or none yet. */
  tracking: { carrier: string; code: string; url: string | null } | null;
  /** Whether the customer can call it off on its page: only before paying. */
  canCancel: boolean;
  /** Whether the customer can still ask the team to cancel a paid order. */
  canWithdraw: boolean;
  /** The last day to give up, as `2026-12-31`. Null while it was not delivered. */
  withdrawUntil: string | null;
  /** When the customer asked to cancel a paid order, in ISO 8601, while the team did not end it: "Em cancelamento". */
  withdrawalAskedAt: string | null;
  /** Of a canceled order that had been paid. `waiting` lasts until the gateway says that it was returned. */
  refund: { state: "waiting" | "done"; cents: number } | null;
  /** The way that was tried last, or that paid. Null before any. */
  payment: PaidBy | null;
  /** The last card, if there was one. `checking`: nothing else can be paid until it has an answer. */
  card: OrderCard | null;
  /** Null while there is no Pix to pay. */
  pix: { code: string; url: string | null; secondsLeft: number } | null;
}

