import { readdir, readFile } from "node:fs/promises";

/** One connection. A query without values may hold several statements. */
export interface Connection {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export const migrationsDir = new URL("../migrations/", import.meta.url);

/** Applies the SQL files not yet recorded, in name order: all of them, or none. Returns their names. */
export async function migrate(connection: Connection, dir = migrationsDir) {
  const files = (await readdir(dir)).filter((file) => file.endsWith(".sql")).sort();
  const applied: string[] = [];
  await connection.query("BEGIN");
  try {
    // Two copies of the API can start together. The second waits here.
    await connection.query("SELECT pg_advisory_xact_lock(20261221)");
    await connection.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const { rows } = await connection.query("SELECT name FROM schema_migrations");
    const done = new Set(rows.map((row) => row.name));
    for (const file of files) {
      if (done.has(file)) continue;
      await connection.query(await readFile(new URL(file, dir), "utf8"));
      await connection.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      applied.push(file);
    }
    await connection.query("COMMIT");
    return applied;
  } catch (error) {
    await connection.query("ROLLBACK").catch(() => {});
    throw error;
  }
}
