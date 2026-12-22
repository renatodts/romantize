import type { Database } from "../database.ts";

export async function countTestOrders(database: Database) {
  const { rows } = await database.query<{ orders: number; sales: number; contacts: number }>(
    `SELECT (SELECT count(*)::integer FROM orders WHERE test) AS orders,
       (SELECT count(*)::integer FROM won_sales WHERE test) AS sales,
       (SELECT count(*)::integer FROM contacts WHERE test) AS contacts`,
  );
  return rows[0] ?? { orders: 0, sales: 0, contacts: 0 };
}

/**
 * Erases the test orders, the test sales and contacts of superbaileys, and all that was kept about them, or nothing if any part fails. Real orders, the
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
    await queries.query(
      "DELETE FROM purchase_messages WHERE order_id = ANY($1::uuid[]) OR sale_id IN (SELECT id FROM won_sales WHERE test)",
      [ids],
    );
    for (const table of ["shipments", "order_items", "payments"]) {
      await queries.query(`DELETE FROM ${table} WHERE order_id = ANY($1::uuid[])`, [ids]);
    }
    await queries.query("DELETE FROM admin_log WHERE area = 'order' AND subject = ANY($1::text[])", [
      rows.map(({ number }) => String(number)),
    ]);
    for (const table of ["order_changes", "order_sends"]) {
      await queries.query(`DELETE FROM ${table} WHERE order_id = ANY($1::uuid[])`, [ids]);
    }
    await queries.query("DELETE FROM admin_log WHERE area = 'sale' AND subject IN (SELECT external_id FROM won_sales WHERE test)");
    await queries.query("UPDATE won_sales SET order_id = NULL WHERE test");
    await queries.query("DELETE FROM orders WHERE id = ANY($1::uuid[])", [ids]);
    await queries.query("DELETE FROM sale_requests WHERE test OR sale_id IN (SELECT id FROM won_sales WHERE test)");
    await queries.query("DELETE FROM won_sales WHERE test");
    await queries.query("DELETE FROM contacts WHERE test");
    // The real store reads everything again from the start.
    await queries.query("DELETE FROM integration_messages");
    await queries.query("UPDATE integration_state SET feed_next = NULL, feed_asked_at = NULL, feed_read_at = NULL, feed_problem = ''");
    // Only a test store writes these.
    await queries.query("DELETE FROM outbox_emails WHERE test");
    await queries.query("DELETE FROM simulated_ends");
    return ids.length;
  });
}
