import type { Connection } from "./migrate.ts";

/**
 * Copies the contacts that were never copied before, all of them or none.
 * Only a database prepared by this API records the copies, so the old site's cannot be the target.
 */
export async function copyNatalContacts(source: Connection, target: Connection) {
  await source.query("BEGIN TRANSACTION READ ONLY");
  await target.query("BEGIN");
  try {
    if (await recordsCopies(source)) throw new Error("the source is a database of the new site");
    if (!(await recordsCopies(target))) throw new Error("the target is not a database of the new site");
    // A second copy started by mistake waits here, then finds the rows recorded.
    await target.query("LOCK TABLE natal_contact_copies IN EXCLUSIVE MODE");

    // As text, because a JavaScript date drops the microseconds.
    const { rows } = await source.query(
      "SELECT id::text, name, email, whatsapp, candle, (created_at AT TIME ZONE 'UTC')::text AS created_at FROM natal_contacts ORDER BY id",
    );
    let added = 0;
    for (const row of rows) {
      const recorded = await target.query(
        "INSERT INTO natal_contact_copies (source_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING source_id",
        [row.id],
      );
      if (recorded.rows.length === 0) continue;
      await target.query(
        "INSERT INTO natal_contacts (name, email, whatsapp, candle, created_at) VALUES ($1, $2, $3, $4, $5::timestamp AT TIME ZONE 'UTC')",
        [row.name, row.email, row.whatsapp, row.candle, row.created_at],
      );
      added += 1;
    }
    await target.query("COMMIT");
    return { found: rows.length, added };
  } catch (error) {
    await target.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await source.query("ROLLBACK").catch(() => {});
  }
}

async function recordsCopies(connection: Connection) {
  const { rows } = await connection.query(
    "SELECT to_regclass('natal_contact_copies') IS NOT NULL AS found",
  );
  return rows[0]?.found === true;
}
