import { burnTime, candleText, shorten, sizePath } from "@romantize/core";
import { photoSrc } from "../catalog.ts";
import type { Queries } from "../database.ts";
import { freeUnits, isPacked, isSelling, saleOf } from "../store/sale.ts";
import type { Store } from "../store/store.ts";

const longestDescription = 1000;

/** Takes away the HTML and the Markdown that somebody pasted in the panel, and keeps their words. */
const plain = (text: string) =>
  text
    .replace(/<\/?[a-z][^<>]*>/gi, "")
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/^(?:#{1,6}|>|[*+-])[ \t]+/gm, "")
    .replace(/(\*\*|__|`)(?=\S)([^\n]*?\S)\1/g, "$2")
    .replace(/(?<![\p{L}\d*_])([*_])(?=[^\s*_])([^*_\n]*[^\s*_])\1(?![\p{L}\d*_])/gu, "$2");

/** What the candle's page says of it, for a customer to read in a conversation: what it is, and then its text. */
function describe(candle: { scent: string; collection: string; burnHours: number | null; mood: string; description: string }) {
  const scent = candle.scent.trim().replace(/\.+$/, "");
  const facts = [
    scent && `Aroma: ${scent}.`,
    `Coleção: ${candle.collection}.`,
    candle.burnHours && `Tempo de queima: ${burnTime(candle.burnHours)}.`,
  ].filter(Boolean);
  const text = candleText({ ...candle, description: plain(candle.description).trim() });
  return shorten([...facts, ...text].join("\n"), longestDescription);
}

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
    scent: string;
    mood: string;
    description: string;
    photo: string | null;
    collection: string;
    burnHours: number | null;
    slug: string;
    shown: boolean;
    hasPage: boolean;
  }>(
    `SELECT product_sizes.id AS "variantId", products.name, product_sizes.label AS variant, product_sizes.price_cents AS "priceCents",
       products.tracks_stock AS tracked, ${isPacked} AS packed, ${freeUnits("$1")} AS free,
       products.scent, products.mood, products.description, ${photoSrc()} AS photo,
       collections.name AS collection, product_sizes.burn_hours AS "burnHours", products.slug,
       product_sizes.photo_id IS NOT NULL AS shown,
       -- As in the site's catalog: a candle has a page while one of its sizes has a price and a photo.
       EXISTS (SELECT 1 FROM product_sizes AS other WHERE other.product_id = products.id AND other.removed_at IS NULL
         AND other.price_cents IS NOT NULL AND other.photo_id IS NOT NULL) AS "hasPage"
     FROM product_sizes JOIN products ON products.id = product_sizes.product_id
     JOIN collections ON collections.id = products.collection
     LEFT JOIN photos ON photos.id = COALESCE(product_sizes.photo_id,
       (SELECT photo_id FROM product_photos WHERE product_photos.product_id = products.id ORDER BY position LIMIT 1))
     WHERE products.published AND product_sizes.removed_at IS NULL AND product_sizes.price_cents IS NOT NULL
     ORDER BY products.name, product_sizes.price_cents, product_sizes.id`,
    [store.test],
  );
  return {
    products: rows.map(({ tracked, packed, free, scent, mood, description, collection, burnHours, photo, slug, shown, hasPage, ...candle }) => ({
      ...candle,
      status: selling ? saleOf({ packed, free }) : "off",
      /** Null: made to order, so it never runs out. */
      available: tracked ? Math.max(0, free) : null,
      description: describe({ scent, collection, burnHours: shown ? burnHours : null, mood, description }),
      /** A new photo gets a new address, so whoever keeps a copy never shows an old one. */
      imageUrl: photo && new URL(photo, store.siteUrl).href,
      productUrl: hasPage ? new URL(shown ? sizePath(slug, candle.variant) : `/velas/${slug}`, store.siteUrl).href : null,
    })),
  };
}
