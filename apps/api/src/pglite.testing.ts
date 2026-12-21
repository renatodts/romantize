import { PGlite } from "@electric-sql/pglite";
import { type Database, createDatabase } from "./database.ts";
import { type Connection, migrate } from "./migrate.ts";

/** Gives PGlite the behavior of a `pg` client: several statements when there are no values. */
export function connect(database: PGlite): Connection {
  return {
    async query(text, values) {
      if (values) return database.query<Record<string, unknown>>(text, values);
      const results = await database.exec(text);
      return { rows: results.at(-1)?.rows ?? [] };
    },
  };
}

/** An in-memory database with every migration applied, and the `pg` pool the login library expects. */
export async function createTestDatabase() {
  const pglite = new PGlite();
  await migrate(connect(pglite));
  const query = async (text: string, values?: unknown[]) => {
    const { rows, affectedRows } = await pglite.query<Record<string, unknown>>(text, values);
    return { rows, rowCount: affectedRows ?? rows.length, command: /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() };
  };
  // PGlite has one connection, so whoever holds it makes the others wait, as a pool of one.
  let last = Promise.resolve();
  const connection = async () => {
    const previous = last;
    let release = () => {};
    last = new Promise((resolve) => (release = resolve));
    await previous;
    return { query, release };
  };
  const pool = {
    connect: connection,
    async query(text: string, values?: unknown[]) {
      const client = await connection();
      try {
        return await client.query(text, values);
      } finally {
        client.release();
      }
    },
  };
  return { pool, database: createDatabase(pool as never) as Database };
}
