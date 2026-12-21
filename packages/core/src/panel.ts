import type { Collection } from "./catalog.ts";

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
  photo: PanelPhoto | null;
  photoAlt: string;
  stock: number;
}

export interface PanelProduct {
  id: string;
  collection: Collection;
  name: string;
  scent: string;
  mood: string;
  published: boolean;
  version: number;
  sizes: PanelSize[];
}

/** Body of `PUT /api/admin/products/:id`. Numbers go as they were typed, and the API reads them. */
export interface ProductForm {
  version: number;
  name: string;
  scent: string;
  mood: string;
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
  photoId: string | null;
  photoAlt: string;
}

export const stockReasons = ["production", "sale", "loss", "count"] as const;

export type StockReason = (typeof stockReasons)[number];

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

export type LogArea = "product" | "stock" | "company" | "shipping";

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
