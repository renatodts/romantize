import type { Store } from "../store/store.ts";

/**
 * Who uses the panel, also who left, so that superbaileys finds the owner of a sale by its `requestedById`. Customers
 * are in another table. Whoever was invited and did not accept has no id yet.
 */
export async function listTeam({ database }: Pick<Store, "database">) {
  const { rows } = await database.query<{ id: string; name: string; email: string; active: boolean }>(
    `SELECT "id", "name", "email", "role" IS NOT DISTINCT FROM 'staff' AS active FROM "user" ORDER BY "createdAt", "id"`,
  );
  return { people: rows };
}
