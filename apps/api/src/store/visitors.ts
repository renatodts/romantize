import { type BagItem, bagLimits } from "@romantize/core";
import type { Queries } from "../database.ts";
import { Refusal } from "./refusal.ts";

const keptMs = 60 * 60_000;

/** Someone who buys, known only by the address they come from. */
export interface Visitor {
  /** The orders they made in the last hour. */
  orders: () => string[];
  made: (orderId: string) => void;
}

/**
 * Remembers which orders each address made, for an hour and only in memory, which is what `/privacidade` says of
 * addresses. Null for an address that is not known: without the proxy, everyone would look like one visitor.
 */
export function rememberVisitors() {
  let made: { address: string; orderId: string; at: number }[] = [];
  return (address: string): Visitor | null => {
    if (!address) return null;
    return {
      orders: () => {
        made = made.filter(({ at }) => at > Date.now() - keptMs);
        return made.filter((one) => one.address === address).map(({ orderId }) => orderId);
      },
      made: (orderId) => void made.push({ address, orderId, at: Date.now() }),
    };
  };
}

/**
 * Refuses a purchase that, with what its visitor already has waiting for payment, holds more units of a size than
 * one purchase may have. Called with the sizes locked, so that two purchases at once see each other.
 */
export async function refuseHoarding(queries: Queries, visitor: Visitor, wanted: BagItem[]) {
  const { rows } = await queries.query(
    `SELECT 1 FROM unnest($2::uuid[], $3::integer[]) AS wanted (size_id, quantity)
     JOIN order_items ON order_items.size_id = wanted.size_id
     JOIN orders ON orders.id = order_items.order_id
     JOIN product_sizes ON product_sizes.id = wanted.size_id JOIN products ON products.id = product_sizes.product_id
     WHERE orders.id = ANY($1::uuid[]) AND orders.status = 'awaiting_payment' AND products.tracks_stock
     GROUP BY wanted.size_id, wanted.quantity HAVING sum(order_items.quantity) + wanted.quantity > $4`,
    [visitor.orders(), wanted.map(({ sizeId }) => sizeId), wanted.map(({ quantity }) => quantity), bagLimits.units],
  );
  if (rows[0]) throw new Refusal("too_many_waiting");
}
