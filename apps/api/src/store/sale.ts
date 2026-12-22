import type { Sale } from "@romantize/core";
import { companyGaps, shippingGaps } from "../admin/overview.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import type { Store } from "./store.ts";

/** More than any order takes. */
const unlimited = 1_000_000;

/** SQL: the units of `product_sizes` that waiting orders hold. Test orders and real ones never compete. */
const heldUnits = (test: string, except = "NULL") => `(
  SELECT COALESCE(sum(order_items.quantity), 0)::integer FROM order_items
  JOIN orders ON orders.id = order_items.order_id
  WHERE order_items.size_id = product_sizes.id AND orders.status = 'awaiting_payment'
    AND orders.test = ${test} AND orders.id IS DISTINCT FROM ${except}::uuid)`;

/** SQL: the units of `product_sizes` left to sell. A candle of `products` without stock control never runs out. */
export const freeUnits = (test: string, except?: string) =>
  `CASE WHEN products.tracks_stock THEN product_sizes.stock - ${heldUnits(test, except)} ELSE ${unlimited} END`;

/** SQL: whether a size of `product_sizes` has all it needs to be sent. */
export const isPacked = `(product_sizes.weight_g IS NOT NULL AND product_sizes.length_cm IS NOT NULL
  AND product_sizes.width_cm IS NOT NULL AND product_sizes.height_cm IS NOT NULL)`;

/** Whether the store takes new purchases, with everything the law and the shipping need filled in. */
export async function isSelling(store: Pick<Store, "sells"> | null, queries: Queries) {
  if (!store?.sells) return false;
  const settings = await readSettings(queries);
  return companyGaps(settings).length === 0 && shippingGaps(settings).length === 0;
}

export function saleOf({ packed, free }: { packed: boolean; free: number }): Sale {
  if (!packed) return "off";
  return free > 0 ? "open" : "sold_out";
}

export interface Item {
  sizeId: string;
  name: string;
  label: string;
  priceCents: number;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  sale: Sale;
  /** Units left to sell. */
  free: number;
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const isUuid = (value: unknown): value is string => typeof value === "string" && uuid.test(value);

/**
 * A size as the site sells it now, or null when it is not on the site. With `anyway`, one that left it is read too,
 * because someone already paid for it.
 */
export async function readItem(queries: Queries, sizeId: unknown, test: boolean, anyway = false): Promise<Item | null> {
  if (!isUuid(sizeId)) return null;
  const { rows } = await queries.query<Item & { packed: boolean }>(
    `SELECT product_sizes.id AS "sizeId", products.name, product_sizes.label,
       product_sizes.price_cents AS "priceCents", product_sizes.weight_g AS "weightG",
       product_sizes.length_cm AS "lengthCm", product_sizes.width_cm AS "widthCm",
       product_sizes.height_cm AS "heightCm", ${isPacked} AS packed,
       ${freeUnits("$2")} AS free
     FROM product_sizes JOIN products ON products.id = product_sizes.product_id
     WHERE product_sizes.id = $1 AND ($3 OR (products.published AND product_sizes.removed_at IS NULL
       AND product_sizes.price_cents IS NOT NULL AND product_sizes.photo_id IS NOT NULL))`,
    [sizeId, test, anyway],
  );
  const row = rows[0];
  return row ? { ...row, sale: saleOf(row) } : null;
}
