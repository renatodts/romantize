import { parseWhatsapp } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { readOrder } from "../store/orders.ts";
import type { Store } from "../store/store.ts";
import { currency } from "./info.ts";

export const pageSize = 100;

/**
 * Waits for the changes that are still being written, so that none with a lower version shows up later. Whoever
 * writes one waits too, so the transaction only reads what it needs.
 */
export async function lockChanges(queries: Queries) {
  await queries.query("SET LOCAL lock_timeout = '3s'");
  await queries.query("LOCK TABLE order_changes IN SHARE MODE");
}

/** An order as superbaileys sees it. The CPF, the address and the key that opens it never go. */
export async function describeOrder(store: Store, queries: Queries, orderId: string, version: number) {
  const { order } = await readOrder(queries, orderId);
  const { rows } = await queries.query<{
    whatsapp: string;
    created_at: Date;
    paid_at: Date | null;
    sale: string | null;
    contact: string | null;
  }>(
    `SELECT orders.whatsapp, orders.created_at, orders.paid_at, won_sales.external_id AS sale, won_sales.contact_id AS contact
     FROM orders LEFT JOIN won_sales ON won_sales.id = orders.sale_id WHERE orders.id = $1`,
    [orderId],
  );
  const { rows: items } = await queries.query(
    `SELECT size_id AS "variantId", product_name AS name, size_label AS variant, quantity, price_cents AS "priceCents"
     FROM order_items WHERE order_id = $1 ORDER BY product_name, size_label`,
    [orderId],
  );
  const more = rows[0];
  return {
    number: order.number,
    version,
    test: order.test,
    saleId: more?.sale ?? null,
    contactId: more?.contact ?? null,
    status: order.status,
    stage: order.stage,
    createdAt: more?.created_at.toISOString() ?? "",
    paidAt: more?.paid_at?.toISOString() ?? null,
    customer: { name: order.name, whatsapp: parseWhatsapp(more?.whatsapp ?? ""), email: order.email },
    items,
    currency,
    itemsCents: order.itemsCents,
    discountCents: order.discountCents,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    // How someone tried to pay is not how it was paid.
    payment: more?.paid_at ? order.payment : null,
    delivery: order.pickup ? "pickup" : "carrier",
    tracking: order.tracking,
    withdrawalAskedAt: order.withdrawalAskedAt,
    refund: order.refund && { state: order.refund.state, cents: order.refund.cents },
    panelUrl: `${store.siteUrl}/admin/pedidos/${order.number}`,
  };
}

/** The orders that changed after a version, the oldest change first, and the version to ask from next. */
export async function listChanged(store: Store, after: number) {
  const changed = await store.database.transaction(async (queries) => {
    await lockChanges(queries);
    const { rows } = await queries.query<{ order_id: string; version: number }>(
      `SELECT order_id, max(version)::float8 AS version FROM order_changes WHERE version > $1
       GROUP BY order_id ORDER BY max(version) LIMIT $2`,
      [after, pageSize],
    );
    return rows;
  });
  const orders = [];
  // Read after its version, so an order is never older than what the version promises.
  for (const { order_id: id, version } of changed) orders.push(await describeOrder(store, store.database, id, version));
  return { orders, next: String(changed.at(-1)?.version ?? after) };
}
