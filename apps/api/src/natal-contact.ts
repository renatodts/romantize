import { type CandleSlug, candleSlugs } from "@romantize/core";

export interface NatalContact {
  name: string | null;
  email: string | null;
  whatsapp: string | null;
  candle: CandleSlug | null;
}

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function phone(value: unknown) {
  const text = clip(value, 32);
  const digits = text.replace(/\D/g, "").slice(0, 15);
  if (!digits) return "";
  return text.startsWith("+") ? `+${digits}` : digits;
}

/** Cleans what a visitor sent. Returns null when there is nothing to store. */
export function parseNatalContact(payload: unknown): NatalContact | null {
  const fields = (payload ?? {}) as Record<string, unknown>;
  const name = clip(fields.name, 80);
  const email = clip(fields.email, 120).toLowerCase();
  const whatsapp = phone(fields.whatsapp);
  if (!name && !email && !whatsapp) return null;
  return {
    name: name || null,
    email: email || null,
    whatsapp: whatsapp || null,
    candle: candleSlugs.find((slug) => slug === fields.candle) ?? null,
  };
}
