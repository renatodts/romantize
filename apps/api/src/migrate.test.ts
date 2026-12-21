import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { migrate } from "./migrate.ts";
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
