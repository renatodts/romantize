export const candleSlugs = ["belem", "grande-alegria", "tesouros"] as const;

export type CandleSlug = (typeof candleSlugs)[number];

/** Body of `POST /api/natal-contact`. Every field may be empty. */
export interface NatalContactPayload {
  name: string;
  email: string;
  whatsapp: string;
  candle: CandleSlug;
}

export * from "./account.ts";
export * from "./board.ts";
export * from "./catalog.ts";
export * from "./format.ts";
export * from "./panel.ts";
export * from "./store.ts";
export * from "./sales.ts";
export * from "./sale-requests.ts";
export * from "./integration.ts";
export * from "./messages.ts";
