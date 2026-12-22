import type { Queries } from "../database.ts";
import { waits } from "./team-orders.ts";

/** SQL: whether the money of a sale that was lost has to be given back. */
export const moneyBack =
  "(won_sales.version > 0 AND lost_at IS NOT NULL AND order_id IS NULL AND (received OR received_by_team_at IS NOT NULL))";

/** How many purchases wait for the team: the orders, and the lost sales whose money has to go back. */
export async function countWaiting(queries: Queries) {
  const { rows } = await queries.query<{ count: number }>(
    `SELECT ((SELECT count(*) FROM orders WHERE ${waits}) + (SELECT count(*) FROM won_sales WHERE ${moneyBack}))::integer AS count`,
  );
  return rows[0]?.count ?? 0;
}
