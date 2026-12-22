import { bagLimits, type CatalogProduct, type CatalogSize } from "@romantize/core";

/** What the browser keeps. Names and prices always come from today's catalog. */
export interface BagEntry {
  size: string;
  quantity: number;
}

/** The bag as it was stored. Anything that is not an item is left out. */
export function parseBag(text: string | null): BagEntry[] {
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? "");
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const bag: BagEntry[] = [];
  for (const entry of stored) {
    const { size, quantity } = (entry ?? {}) as Partial<BagEntry>;
    if (typeof size !== "string" || !size || bag.some((other) => other.size === size)) continue;
    if (!Number.isInteger(quantity) || Number(quantity) < 1) continue;
    bag.push({ size, quantity: Math.min(Number(quantity), bagLimits.units) });
  }
  return bag.slice(0, bagLimits.sizes);
}

/** One more unit of a size. The bag comes back as it was when it cannot take it. */
export function addToBag(bag: BagEntry[], { id, available }: CatalogSize): BagEntry[] {
  const quantity = bag.find(({ size }) => size === id)?.quantity ?? 0;
  if (quantity >= available || (quantity === 0 && bag.length >= bagLimits.sizes)) return bag;
  return quantity === 0 ? [...bag, { size: id, quantity: 1 }] : setQuantity(bag, id, quantity + 1);
}

export const setQuantity = (bag: BagEntry[], size: string, quantity: number) =>
  bag.map((entry) => (entry.size === size ? { size, quantity } : entry));

export const removeFromBag = (bag: BagEntry[], sizes: string[]) => bag.filter(({ size }) => !sizes.includes(size));

interface ReadyLine {
  /** `fewer`: there are not as many as the visitor wanted, so the quantity went down. */
  state: "ready" | "fewer";
  id: string;
  candle: CatalogProduct;
  size: CatalogSize;
  quantity: number;
}

/** An item that cannot be bought now. One that left the site has no name to show. */
interface OutLine {
  state: "sold_out" | "gone";
  id: string;
  candle: CatalogProduct | null;
  size: CatalogSize | null;
}

export type BagLine = ReadyLine | OutLine;

/** The bag with today's names, prices and units. */
export function bagLines(bag: BagEntry[], products: CatalogProduct[]): BagLine[] {
  return bag.map(({ size: id, quantity }) => {
    const candle = products.find(({ sizes }) => sizes.some((size) => size.id === id)) ?? null;
    const size = candle?.sizes.find((other) => other.id === id) ?? null;
    if (!candle || !size || size.sale === "off") return { state: "gone", id, candle, size };
    if (size.sale === "sold_out") return { state: "sold_out", id, candle, size };
    // An API older than this site, which runs for a moment during an update, does not say how many.
    const available = size.available ?? 1;
    const state = quantity > available ? "fewer" : "ready";
    return { state, id, candle, size, quantity: Math.min(quantity, available) };
  });
}

const canBuy = (line: BagLine): line is ReadyLine => line.state === "ready" || line.state === "fewer";

/** Only what can be bought now. */
export const buyable = (lines: BagLine[]) => lines.filter(canBuy);

export const unitsOf = (lines: BagLine[]) => buyable(lines).reduce((sum, { quantity }) => sum + quantity, 0);

export const totalOf = (lines: BagLine[]) =>
  buyable(lines).reduce((sum, { size, quantity }) => sum + size.priceCents * quantity, 0);

export const candles = (units: number) => (units === 1 ? "1 vela" : `${units} velas`);
