import type { AccountOrder, AccountOrders } from "@romantize/core";
import type { Queries } from "../database.ts";
import { gaveUp, stageOf } from "../store/orders.ts";
import type { Customer } from "./auth.ts";

const pageSize = 20;

/**
 * The orders of a customer, older than the number `before`: the ones made with the account and, once the
 * email is confirmed, those made with that email and no account.
 */
export async function listOrders(queries: Queries, { id, email, confirmed }: Customer, before = ""): Promise<AccountOrders> {
  const { rows } = await queries.query<Omit<AccountOrder, "createdAt"> & { createdAt: Date }>(
    `SELECT number, access_key AS key, status, ${stageOf} AS stage, ${gaveUp} AS "gaveUp", created_at AS "createdAt", total_cents AS "totalCents",
       (SELECT json_agg(json_build_object('name', product_name, 'size', size_label, 'quantity', quantity)
          ORDER BY product_name, size_label) FROM order_items WHERE order_id = orders.id) AS items
     FROM orders
     WHERE (customer_id = $1 OR ($3 AND customer_id IS NULL AND email = $2)) AND ($4::integer IS NULL OR number < $4)
     ORDER BY number DESC LIMIT $5`,
    [id, email, confirmed, /^\d{1,9}$/.test(before) ? Number(before) : null, pageSize + 1],
  );
  return {
    orders: rows.slice(0, pageSize).map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    more: rows.length > pageSize,
  };
}
