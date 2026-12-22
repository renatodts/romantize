import type { Queries } from "../database.ts";
import { freeUnits, isPacked, isSelling, saleOf } from "../store/sale.ts";
import type { Store } from "../store/store.ts";

/** What the site shows with a price, for someone to choose the candles of a sale. */
export async function listForSale(store: Store) {
  const queries: Queries = store.database;
  const selling = await isSelling(store, queries);
  const { rows } = await queries.query<{
    variantId: string;
    name: string;
    variant: string;
    priceCents: number;
    tracked: boolean;
    packed: boolean;
    free: number;
  }>(
    `SELECT product_sizes.id AS "variantId", products.name, product_sizes.label AS variant, product_sizes.price_cents AS "priceCents",
       products.tracks_stock AS tracked, ${isPacked} AS packed, ${freeUnits("$1")} AS free
     FROM product_sizes JOIN products ON products.id = product_sizes.product_id
     WHERE products.published AND product_sizes.removed_at IS NULL AND product_sizes.price_cents IS NOT NULL
     ORDER BY products.name, product_sizes.price_cents, product_sizes.id`,
    [store.test],
  );
  return {
    products: rows.map(({ tracked, packed, free, ...candle }) => ({
      ...candle,
      status: selling ? saleOf({ packed, free }) : "off",
      /** Null: made to order, so it never runs out. */
      available: tracked ? Math.max(0, free) : null,
    })),
  };
}
