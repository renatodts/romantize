import { cp, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { migrate, migrationsDir } from "./migrate.ts";
import { connect } from "./pglite.testing.ts";

async function folder(files: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "migrations-"));
  for (const [name, sql] of Object.entries(files)) await writeFile(join(dir, name), sql);
  return pathToFileURL(`${dir}/`);
}

test("applies each file once, in name order", async () => {
  const connection = connect(new PGlite());
  const first = { "1.sql": "CREATE TABLE a (n int); INSERT INTO a VALUES (1);" };
  const second = { "2.sql": "UPDATE a SET n = n + 1;" };
  expect(await migrate(connection, await folder({ ...second, ...first }))).toEqual(["1.sql", "2.sql"]);
  expect(await migrate(connection, await folder({ ...first, ...second }))).toEqual([]);
  expect(await migrate(connection, await folder({ ...first, ...second, "3.sql": second["2.sql"] }))).toEqual(["3.sql"]);
  expect((await connection.query("SELECT n FROM a")).rows).toEqual([{ n: 3 }]);
});

test("applies nothing when one file fails", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({ "1.sql": "CREATE TABLE a (n int);", "2.sql": "SELECT nothing;" });
  await expect(migrate(connection, dir)).rejects.toThrow();
  const { rows } = await connection.query("SELECT to_regclass('a') AS a, to_regclass('schema_migrations') AS m");
  expect(rows).toEqual([{ a: null, m: null }]);
});

test("what the team typed before the collections became records stays as it was", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261222030000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  await connection.query(`
    INSERT INTO photos (data, width, height) VALUES ('\\x01', 10, 20);
    UPDATE products SET name = 'Calma nova', mood = 'Noite', published = false, version = 4 WHERE slug = 'calma';
    UPDATE product_sizes SET price_cents = 6990, weight_g = 410, stock = 7, photo_id = (SELECT id FROM photos WHERE data IS NOT NULL)
      WHERE label = '170 g';
    INSERT INTO products (slug, collection, name, position) VALUES ('mel', 'natal-2026', 'Mel', 4);
    UPDATE store_settings SET legal_name = 'Romantize Ltda', version = 3;`);
  const read = async () => {
    const tables = ["products", "product_sizes", "store_settings", "photos"];
    const rows = await Promise.all(tables.map((name) => connection.query(`SELECT * FROM ${name} ORDER BY id`)));
    return rows.map((result) => result.rows);
  };
  const before = await read();
  await migrate(connection);
  const after = await read();
  before.forEach((rows, table) => {
    for (const row of rows) expect(after[table]).toContainEqual(expect.objectContaining(row));
  });
  // The version still running keeps creating products as it did.
  await connection.query("INSERT INTO products (slug, collection, name, position) VALUES ('a', 'rituais', 'A', 9)");
  await expect(
    connection.query("INSERT INTO products (slug, collection, name, position) VALUES ('b', 'outra', 'B', 9)"),
  ).rejects.toThrow();
});
