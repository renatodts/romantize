import type { PGlite } from "@electric-sql/pglite";
import type { Connection } from "./migrate.ts";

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
