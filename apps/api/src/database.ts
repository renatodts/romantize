import type { NatalContact } from "./natal-contact.ts";

export type Row = Record<string, unknown>;

/** Runs one statement. */
export interface Queries {
  query<T = Row>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
}

/** The part of a Postgres client this API uses. */
export interface Database extends Queries {
  /** Runs `work` on one connection: everything it changed is kept, or nothing if it throws. */
  transaction<T>(work: (queries: Queries) => Promise<T>): Promise<T>;
}

interface Client extends Queries {
  release(error?: boolean): void;
}

export interface Pool extends Queries {
  connect(): Promise<Client>;
}

export function createDatabase(pool: Pool): Database {
  return {
    query: (text, values) => pool.query(text, values),
    async transaction(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {
          broken = true;
        });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}

export async function insertNatalContact(database: Queries, contact: NatalContact) {
  await database.query(
    "INSERT INTO natal_contacts (name, email, whatsapp, candle) VALUES ($1, $2, $3, $4)",
    [contact.name, contact.email, contact.whatsapp, contact.candle],
  );
}
