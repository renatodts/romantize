import type { Database } from "../database.ts";

export async function countTestOrders(database: Database) {
  const { rows } = await database.query<{ count: number }>("SELECT count(*)::integer AS count FROM orders WHERE test");
  return rows[0]?.count ?? 0;
}

/**
 * Erases the test orders and all that was kept about them, or nothing if any part fails. Real orders, the
 * stock, the settings and the accounts stay. Answers how many there were.
 */
export function eraseTestOrders(database: Database) {
  return database.transaction(async (queries) => {
    const { rows } = await queries.query<{ id: string; number: number }>("SELECT id, number FROM orders WHERE test FOR UPDATE");
    const ids = rows.map(({ id }) => id);
    const payments = "SELECT id FROM payments WHERE order_id = ANY($1::uuid[])";
    await queries.query("UPDATE orders SET paid_by = NULL WHERE id = ANY($1::uuid[])", [ids]);
    await queries.query(
      `DELETE FROM webhook_events USING payments WHERE payments.order_id = ANY($1::uuid[])
         AND webhook_events.provider = payments.provider AND webhook_events.gateway_id = payments.gateway_id`,
      [ids],
    );
    await queries.query(`DELETE FROM refunds WHERE payment_id IN (${payments})`, [ids]);
    for (const table of ["shipments", "order_items", "payments"]) {
      await queries.query(`DELETE FROM ${table} WHERE order_id = ANY($1::uuid[])`, [ids]);
    }
    await queries.query("DELETE FROM admin_log WHERE area = 'order' AND subject = ANY($1::text[])", [
      rows.map(({ number }) => String(number)),
    ]);
    await queries.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [ids]);
    // Only a test store writes these.
    await queries.query("DELETE FROM outbox_emails WHERE test");
    await queries.query("DELETE FROM simulated_ends");
    return ids.length;
  });
}
