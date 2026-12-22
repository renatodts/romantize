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

export type LogArea = "product" | "stock" | "company" | "shipping" | "collection" | "banner";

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
}

export function sizeGaps(size: PanelSize): SizeGap[] {
  const gaps: SizeGap[] = [];
  if (!size.priceCents) gaps.push("price");
  if (!size.photo) gaps.push("photo");
  if (!size.weightG || !size.lengthCm || !size.widthCm || !size.heightCm) gaps.push("package");
  if (size.stock === 0) gaps.push("stock");
  return gaps;
}
