import type { Address, Order, OrderStage, OrderStatus } from "./store.ts";

export const passwordLength = { min: 8, max: 128 };
export const addressLimit = 10;

export interface SavedAddress extends Address {
  id: string;
  /** The one the checkout starts with. */
  main: boolean;
}

/** Answer of `GET /api/account`: null when nobody is signed in. What was not given is empty text. */
export interface Account {
  name: string;
  email: string;
  /** Whether the link of the email was opened. Until then, orders made without the account are not listed. */
  confirmed: boolean;
  /** In the test store, emails only reach the team. */
  test: boolean;
  /** As people write them. */
  whatsapp: string;
  cpf: string;
  /** The main one first. */
  addresses: SavedAddress[];
}

export interface AccountOrder {
  number: number;
  /** Opens its page. */
  key: string;
  status: OrderStatus;
  stage: OrderStage | null;
  /** The customer asked to cancel it after paying, and the team did not end it: "Em cancelamento". */
  gaveUp: boolean;
  /** ISO 8601. */
  createdAt: string;
  totalCents: number;
  items: Pick<Order["items"][number], "name" | "size" | "quantity">[];
}

/** Answer of `GET /api/account/orders?before=<number>`, the newest first. */
export interface AccountOrders {
  orders: AccountOrder[];
  /** Whether there are older ones. */
  more: boolean;
}
