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

/** Candles of before the stock control could be turned off. Each one goes on being counted. */
const tracked = (rows: object[]) => rows.map((row) => ({ ...row, tracks_stock: true }));

/** The statements that made an order before there was a pickup. */
const order = (key: string, status: string) => `
    INSERT INTO orders (access_key, request_key, request_hash, test, status, name, email, whatsapp, cpf, cep, street,
      street_number, complement, district, city, state, items_cents, shipping_cents, total_cents, shipping_service,
      shipping_name, shipping_days, expires_at, paid_at)
    VALUES ('${key}', gen_random_uuid(), 'h', true, '${status}', 'Ana', 'ana@example.com', '5548936182576', '1', '01310100',
      'Avenida Paulista', '1', '', 'Bela Vista', 'São Paulo', 'SP', 6500, 1890, 8390, '1', 'PAC', 8, now(), now());
    INSERT INTO order_items SELECT orders.id, product_sizes.id, 'Calma', '170 g', 6500, 1
      FROM orders, (SELECT id FROM product_sizes LIMIT 1) AS product_sizes WHERE access_key = '${key}';
    INSERT INTO payments (order_id, provider, status, gateway_id)
      SELECT id, 'simulation', '${status === "paid" ? "paid" : "open"}', '${key}' FROM orders WHERE access_key = '${key}';`;

test("orders of the version before cards and refunds open as they were", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261222200000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  await connection.query("UPDATE store_settings SET pickup = true, preparation_days = 4");
  await connection.query("UPDATE product_sizes SET stock = 7");
  for (const statement of (order("a", "paid") + order("b", "awaiting_payment")).split(";")) {
    if (statement.trim()) await connection.query(statement);
  }
  const read = async () => {
    const tables = ["orders", "order_items", "payments", "products", "product_sizes", "store_settings"];
    return Promise.all(tables.map(async (name) => (await connection.query(`SELECT * FROM ${name}`)).rows));
  };
  const before = await read();
  await migrate(connection);
  const after = await read();
  before.forEach((rows, table) => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(after[table]).toContainEqual(expect.objectContaining(row));
  });
  const { rows } = await connection.query(
    `SELECT access_key, pickup, canceled_at, paid_by = payments.id AS named, method FROM orders
     JOIN payments ON payments.order_id = orders.id ORDER BY access_key`,
  );
  expect(rows).toEqual([
    { access_key: "a", pickup: false, canceled_at: null, named: true, method: "pix" },
    { access_key: "b", pickup: false, canceled_at: null, named: null, method: "pix" },
  ]);
  // The version still running keeps making orders as it did.
  for (const statement of order("c", "expired").split(";")) if (statement.trim()) await connection.query(statement);
});

test("orders, products and staff stay as they were when customers get accounts", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261223000000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  const run = async (text: string) => {
    for (const statement of text.split(";")) if (statement.trim()) await connection.query(statement);
  };
  await run(`UPDATE products SET mood = 'Noite', version = 4;
    INSERT INTO "user" ("id", "name", "email", "emailVerified", "role") VALUES ('u', 'Ana', 'ana@example.com', true, 'staff');
    INSERT INTO "session" ("id", "expiresAt", "token", "updatedAt", "userId") VALUES ('s', now(), 't', now(), 'u');
    INSERT INTO outbox_emails (key, recipient, subject, html, text, test) VALUES ('k', 'a@example.com', 's', 'h', 't', true);
    ${order("a", "paid")}`);
  const read = () => {
    const tables = ["orders", "order_items", "payments", "products", "product_sizes", '"user"', '"session"', "outbox_emails"];
    return Promise.all(tables.map(async (name) => (await connection.query(`SELECT * FROM ${name}`)).rows));
  };
  const before = await read();
  expect(before.every((rows) => rows.length > 0)).toBe(true);
  await migrate(connection);
  const [orders = [], ...others] = await read();
  expect(orders).toEqual(before[0]?.map((row) => expect.objectContaining({ ...row, customer_id: null })));
  expect(others).toEqual(before.slice(1).map((rows, table) => (table === 2 ? tracked(rows) : table === 6 ? rows.map((row) => ({ ...row, send_until: null })) : rows)));
  // The version still running keeps making orders as it did.
  await run(order("b", "expired"));
});

test("orders of the last version stay as they were, neither prepared nor sent, and nothing of the panel is lost", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261223100000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  const run = async (text: string) => {
    for (const statement of text.split(";")) if (statement.trim()) await connection.query(statement);
  };
  await run(`UPDATE store_settings SET legal_name = 'Romantize Ltda', cnpj = '11222333000181', preparation_days = 4;
    UPDATE products SET mood = 'Noite', version = 4; UPDATE product_sizes SET stock = 7, price_cents = 6990;
    ${order("a", "paid")}${order("b", "awaiting_payment")}`);
  const tables = ["orders", "store_settings", "order_items", "payments", "products", "product_sizes", "banners", "collections"];
  const read = () => Promise.all(tables.map(async (name) => (await connection.query(`SELECT * FROM ${name}`)).rows));
  const before = await read();
  expect(before.every((rows) => rows.length > 0)).toBe(true);
  await migrate(connection);
  const after = await read();
  const untouched = {
    preparing_at: null,
    sent_at: null,
    delivered_at: null,
    undelivered_at: null,
    withdrawal_asked_at: null,
    withdrawal_closed_at: null,
    invoice_issued: false,
    sale_id: null,
    discount_cents: 0,
  };
  expect(after[0]).toEqual(before[0]?.map((row) => ({ ...row, ...untouched })));
  expect(after[1]).toEqual(before[1]?.map((row) => ({ ...row, state_register: "" })));
  expect(after.slice(2)).toEqual(before.slice(2).map((rows, table) => (table === 2 ? tracked(rows) : rows)));
  // The version still running keeps making orders as it did.
  await run(order("c", "expired"));
});

test("a refund of the version before parts goes on being all of the payment", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261223300000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  for (const statement of `${order("a", "paid")} INSERT INTO refunds (payment_id) SELECT id FROM payments`.split(";")) {
    if (statement.trim()) await connection.query(statement);
  }
  const { rows: before } = await connection.query("SELECT * FROM refunds");
  await migrate(connection);
  const { rows: after } = await connection.query("SELECT * FROM refunds");
  const part = { cents: null, kept_shipping_cents: 0, kept_return_cents: 0, asked_at: null, by_hand: false };
  expect(after).toEqual([{ ...before[0], ...part, request_key: expect.any(String) }]);
});

test("a sale that had already changed after it was paid still asks for someone to look at it", async () => {
  const connection = connect(new PGlite());
  const dir = await folder({});
  for (const file of await readdir(migrationsDir)) {
    if (file < "20261228000000") await cp(new URL(file, migrationsDir), new URL(file, dir));
  }
  await migrate(connection, dir);
  await connection.query(
    `INSERT INTO won_sales (external_id, version, test, access_key, late_at) VALUES ('changed', 4, true, 'k', now()), ('same', 3, true, 'k', NULL)`,
  );
  await migrate(connection);
  const { rows } = await connection.query("SELECT external_id, late_terms, checked_terms FROM won_sales ORDER BY external_id");
  expect(rows).toEqual([
    { external_id: "changed", late_terms: "", checked_terms: null },
    { external_id: "same", late_terms: null, checked_terms: null },
  ]);
});
