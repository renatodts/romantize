import type { NatalContact } from "./natal-contact.ts";

/** The part of a Postgres client this API uses. */
export interface Database {
  query(text: string, values: unknown[]): Promise<unknown>;
}

export async function insertNatalContact(database: Database, contact: NatalContact) {
  await database.query(
    "INSERT INTO natal_contacts (name, email, whatsapp, candle) VALUES ($1, $2, $3, $4)",
    [contact.name, contact.email, contact.whatsapp, contact.candle],
  );
}
