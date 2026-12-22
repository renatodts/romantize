import type { Order, OrderStage, OrderStatus, Payer } from "./store.ts";

/** Why a field was refused. The panel turns each one into a sentence. */
export type FieldProblem = "required" | "invalid" | "duplicate" | "too_long" | "unchanged";

/** Body of an error. `fields` names each refused field, such as `sizes.0.price`. */
export interface Failure {
  error: { code: string; fields?: Record<string, FieldProblem> };
}

/** What a size still needs before it can be sold online. */
export type SizeGap = "price" | "photo" | "package" | "stock";

export interface PanelPhoto {
  id: string;
  src: string;
  width: number;
  height: number;
}

export interface PanelSize {
  id: string;
  label: string;
  priceCents: number | null;
  weightG: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  burnHours: number | null;
  photo: PanelPhoto | null;
  photoAlt: string;
  stock: number;
}

export interface PanelProduct {
  id: string;
  /** The `id` of its collection. */
  collection: string;
  name: string;
  scent: string;
  mood: string;
  description: string;
  published: boolean;
  /** False when it is for sale without a count, in every size. */
  tracksStock: boolean;
  version: number;
  sizes: PanelSize[];
  /** Beyond the photo of each size. */
  photos: (PanelPhoto & { alt: string })[];
}

/**
 * Body of `PUT /api/admin/products/:id`. Numbers go as they were typed, and the API reads them.
 * An optional field that is absent keeps what is stored: a page opened before it existed never sends it.
 */
export interface ProductForm {
  version: number;
  name: string;
  scent: string;
  mood: string;
  collection?: string;
  description?: string;
  photos?: { photoId: string; alt: string }[];
  published: boolean;
  tracksStock?: boolean;
  /** In the order the site shows them. A current size that is not here is removed. */
  sizes: SizeForm[];
}

export interface SizeForm {
  /** Absent in a new size. */
  id?: string;
  label: string;
  price: string;
  weight: string;
  length: string;
  width: string;
  height: string;
  burnHours?: string;
  photoId: string | null;
  photoAlt: string;
}

export interface PanelCollection {
  id: string;
  slug: string;
  name: string;
  text: string;
  version: number;
  /** How many of its candles are on the site. */
  onSite: number;
  homeWide: PanelPhoto | null;
  homeTall: PanelPhoto | null;
  pageWide: PanelPhoto | null;
  pageTall: PanelPhoto | null;
}

/** Body of `PUT /api/admin/collections/:id`. */
export interface CollectionForm {
  version: number;
  name: string;
  text: string;
  homeWideId: string | null;
  homeTallId: string | null;
  pageWideId: string | null;
  pageTallId: string | null;
}

/** Body of `PUT /api/admin/collections/order`: the new order, and the one the person was looking at. */
export interface CollectionOrder {
  ids: string[];
  expected: string[];
}

export interface PanelBanner {
  place: string;
  title: string;
  text: string;
  version: number;
  wide: PanelPhoto | null;
  tall: PanelPhoto | null;
}

/** Body of `PUT /api/admin/banners/:place`. */
export interface BannerForm {
  version: number;
  title: string;
  text: string;
  wideId: string | null;
  tallId: string | null;
}

export const stockReasons = ["production", "sale", "loss", "count"] as const;

/** `cancel` is written by the store itself, and never chosen in a count. */
export type StockReason = (typeof stockReasons)[number] | "cancel";

/** Body of `POST /api/admin/stock/:sizeId`. */
export interface StockForm {
  quantity: string;
  /** The count the person was looking at. */
  expected: number;
  reason: StockReason;
}

export interface StockMovement {
  at: string;
  by: string | null;
  from: number;
  to: number;
  reason: StockReason;
}

export interface CompanyForm {
  legalName: string;
  cnpj: string;
  /** "Inscrição estadual". Empty for a company that has none. */
  stateRegister: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  email: string;
  whatsapp: string;
}

export interface ShippingForm {
  originCep: string;
  preparationDays: string;
  pickup: boolean;
}

/** Answer of `GET /api/admin/settings` and of saving either form, which sends `version` back. */
export interface PanelSettings {
  version: number;
  company: CompanyForm;
  shipping: ShippingForm;
}

export type LogArea = "product" | "stock" | "company" | "shipping" | "collection" | "banner" | "order" | "sale";

export type LogValue = string | number | boolean | null;

export interface LogChange {
  field: string;
  /** The size it belongs to, when the change is in one. */
  size?: string;
  from: LogValue;
  to: LogValue;
}

export interface LogEntry {
  at: string;
  by: string;
  area: LogArea;
  subject: string;
  changes: LogChange[];
}

export type Missing =
  | { area: "company" | "shipping"; field: string }
  | { area: "product" | "stock"; productId: string; product: string; size: string; gaps: SizeGap[] };

/** Answer of `GET /api/admin/overview`. */
export interface Overview {
  missing: Missing[];
  changes: LogEntry[];
  /** Orders that wait for the team. */
  orders: number;
}

/** `todo`: something waits for the team. `done`: delivered or canceled. */
export const orderViews = ["todo", "sent", "done", "unpaid", "all"] as const;

export type OrderView = (typeof orderViews)[number];

export interface TeamOrderLine {
  number: number;
  test: boolean;
  /** ISO 8601. */
  createdAt: string;
  name: string;
  items: Pick<Order["items"][number], "name" | "size" | "quantity">[];
  totalCents: number;
  pickup: boolean;
  status: OrderStatus;
  stage: OrderStage | null;
  /** The customer gave up, and the team did not end it. */
  gaveUp: boolean;
  /** Of an order that was canceled: its parcel or its label did not come back. */
  parcelOut: boolean;
  /** Of an order that was canceled: someone has to return the money at the gateway, or say that they did. */
  refundByHand: boolean;
  /** Null for an order that was never paid. */
  invoiceIssued: boolean | null;
}

/** Answer of `GET /api/admin/orders?show=&q=&after=`. */
export interface TeamOrders {
  orders: TeamOrderLine[];
  more: boolean;
}

export interface TeamShipment {
  /** `manual`: sent by hand. */
  provider: "manual" | "simulated" | "melhor-envio";
  status: "buying" | "ready" | "posted" | "delivered" | "undelivered";
  service: string;
  tracking: string;
  priceCents: number | null;
  /** What the provider said when it refused something. */
  problem: string;
  /** Asked to be canceled, and not confirmed yet. */
  canceling: boolean;
}

/** Answer of `GET /api/admin/orders/:number`. */
export interface TeamOrder {
  order: Order;
  createdAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  whatsapp: string;
  cpf: string;
  /** What was paid, with the interest of the installments. */
  paidCents: number;
  /** The store stopped asking for the refund, and waits for someone to return the money and say so. */
  refundByHand: boolean;
  /** Paid when the units had ended. */
  stockShort: boolean;
  /** Null for an order that was never paid. */
  invoiceIssued: boolean | null;
  /** Whether a parcel ever left, or the order was handed over. Its units then do not return by themselves. */
  wasSent: boolean;
  parcelOut: boolean;
  shipment: TeamShipment | null;
  history: LogEntry[];
}

/** Answer of `GET /api/admin/orders/:number/label`. */
export interface LabelOffer {
  service: string;
  priceCents: number;
  /** What the customer paid for the shipping. */
  paidCents: number;
}

/** Body of `POST /api/admin/orders/:number/label`. */
export interface LabelForm {
  /** The price that was on the page. */
  priceCents: number;
  /** Only when the invoice is marked as issued. */
  invoiceKey: string;
}

/** Body of `POST /api/admin/orders/:number/sent`. */
export interface SentForm {
  carrier: string;
  tracking: string;
}

/** Body of `POST /api/admin/orders/:number/gave-up`. */
export interface GaveUpForm {
  /** When the customer said so, as `2026-12-31`. */
  day: string;
}

/** Body of `POST /api/admin/orders/:number/cancel`. All but `stage` only for a paid order. */
export interface CancelForm {
  /** Where the order was on the page. */
  stage: string;
  shippingBy: Payer;
  returnBy: Payer;
  /** As it was typed. Empty when nothing is to be taken for the way back. */
  returnPrice: string;
  /** What the page showed that goes back. */
  refundCents: number;
}

export function sizeGaps(size: PanelSize, { tracksStock }: Pick<PanelProduct, "tracksStock">): SizeGap[] {
  const gaps: SizeGap[] = [];
  if (!size.priceCents) gaps.push("price");
  if (!size.photo) gaps.push("photo");
  if (!size.weightG || !size.lengthCm || !size.widthCm || !size.heightCm) gaps.push("package");
  if (tracksStock && size.stock === 0) gaps.push("stock");
  return gaps;
}
