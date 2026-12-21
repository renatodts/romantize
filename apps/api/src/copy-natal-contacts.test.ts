import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, expect, test } from "vitest";
import { copyNatalContacts } from "./copy-natal-contacts.ts";
import { type Connection, migrate, migrationsDir } from "./migrate.ts";
import { connect } from "./pglite.testing.ts";

let source: Connection;
let target: Connection;

beforeEach(async () => {
  source = connect(new PGlite());
  target = connect(new PGlite());
  await source.query(await readFile(new URL("20261205160000_create_natal_contacts.sql", migrationsDir), "utf8"));
  await migrate(target);
  await source.query(`INSERT INTO natal_contacts (name, email, whatsapp, candle, created_at) VALUES
    ('Ana', 'ana@example.com', '48936182576', 'belem', '2026-12-10 10:00:00.123456-03'),
    ('Bia', NULL, NULL, NULL, '2026-12-11 00:00:00Z')`);
});

const names = async (database: Connection) =>
  (await database.query("SELECT name FROM natal_contacts ORDER BY name")).rows.map((row) => row.name);

test("copies every contact with its date, once", async () => {
  await target.query("INSERT INTO natal_contacts (name) VALUES ('Caio')");
  expect(await copyNatalContacts(source, target)).toEqual({ found: 2, added: 2 });
  expect(await copyNatalContacts(source, target)).toEqual({ found: 2, added: 0 });
  expect(await names(target)).toEqual(["Ana", "Bia", "Caio"]);
  const { rows } = await target.query(
    "SELECT email, whatsapp, candle, created_at = '2026-12-10 13:00:00.123456Z' AS same_date FROM natal_contacts WHERE name = 'Ana'",
  );
  expect(rows).toEqual([{ email: "ana@example.com", whatsapp: "48936182576", candle: "belem", same_date: true }]);
});

test("a later copy brings only the late contacts, not one deleted since", async () => {
  await copyNatalContacts(source, target);
  await target.query("DELETE FROM natal_contacts WHERE name = 'Ana'");
  await source.query("INSERT INTO natal_contacts (name) VALUES ('Davi')");
  expect(await copyNatalContacts(source, target)).toEqual({ found: 3, added: 1 });
  expect(await names(target)).toEqual(["Bia", "Davi"]);
});

test("refuses swapped databases and changes neither", async () => {
  await target.query("INSERT INTO natal_contacts (name) VALUES ('Caio')");
  await expect(copyNatalContacts(target, source)).rejects.toThrow("the source is a database of the new site");
  await expect(copyNatalContacts(source, source)).rejects.toThrow();
  expect(await names(source)).toEqual(["Ana", "Bia"]);
  expect(await names(target)).toEqual(["Caio"]);
});

test("adds nothing when it fails midway", async () => {
  await target.query("ALTER TABLE natal_contacts ADD CHECK (name <> 'Bia')");
  await expect(copyNatalContacts(source, target)).rejects.toThrow();
  expect(await names(target)).toEqual([]);
  await target.query("ALTER TABLE natal_contacts DROP CONSTRAINT natal_contacts_name_check");
  expect(await copyNatalContacts(source, target)).toEqual({ found: 2, added: 2 });
});
