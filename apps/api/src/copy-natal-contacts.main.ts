import { Client } from "pg";
import { copyNatalContacts } from "./copy-natal-contacts.ts";

// Run by hand: see "Copying the Natal contacts" in docs/development.md.
const { SOURCE_DATABASE_URL, DATABASE_URL } = process.env;
if (!SOURCE_DATABASE_URL || !DATABASE_URL) {
  console.error("SOURCE_DATABASE_URL and DATABASE_URL are required");
  process.exit(1);
}

const source = new Client({ connectionString: SOURCE_DATABASE_URL });
const target = new Client({ connectionString: DATABASE_URL });
try {
  await Promise.all([source.connect(), target.connect()]);
  const { found, added } = await copyNatalContacts(source, target);
  console.log(`contacts in the source: ${found}; copied now: ${added}`);
} catch (error) {
  // A database error can quote a contact in its detail, so print the message only.
  console.error("nothing was copied:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
