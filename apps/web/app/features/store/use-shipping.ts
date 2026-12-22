import type { BagItem, ShippingQuote } from "@romantize/core";
import { useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";
import { ApiError, api } from "../../components/api";

export type Shipping =
  | { state: "waiting" | "loading" }
  | { state: "ready"; quote: ShippingQuote }
  | { state: "failed"; code: string };

export const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : "unknown");

/** Answers that mean that the prices or units on the page are no longer true. */
export const isStale = (code: string) => ["price_changed", "sold_out", "not_for_sale", "no_pickup"].includes(code);

type AskShipping = (wanted: { items: BagItem[]; cep: string }) => Promise<ShippingQuote>;

const askStore: AskShipping = (wanted) => api.post("/shipping/quotes", wanted);

/** The ways to send these items to a CEP, asked again when either changes. `itemsCents` is what the page shows. */
export function useShipping(items: BagItem[], itemsCents: number, cep: string | null, askQuote = askStore) {
  const [shipping, setShipping] = useState<Shipping>({ state: "waiting" });
  const { revalidate } = useRevalidator();
  const wanted = cep && items.length > 0 ? JSON.stringify({ items, cep }) : null;
  const latest = useRef<string | null>(null);

  async function ask(body: string) {
    setShipping({ state: "loading" });
    try {
      const quote = await askQuote(JSON.parse(body));
      if (latest.current !== body) return;
      setShipping({ state: "ready", quote });
      if (quote.itemsCents !== itemsCents) await revalidate();
    } catch (error) {
      if (latest.current !== body) return;
      const code = codeOf(error);
      setShipping({ state: "failed", code });
      if (isStale(code)) await revalidate();
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: only other items or another CEP ask again
  useEffect(() => {
    const first = latest.current === null;
    latest.current = wanted;
    if (!wanted) return setShipping({ state: "waiting" });
    setShipping({ state: "loading" });
    // Someone pressing "+" several times asks once.
    const timer = setTimeout(() => void ask(wanted), first ? 0 : 500);
    return () => clearTimeout(timer);
  }, [wanted]);

  return { shipping, askAgain: async () => void (wanted && (await ask(wanted))) };
}
