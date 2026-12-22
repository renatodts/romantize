import type { Catalog } from "@romantize/core";
import { beforeEach, expect, test } from "vitest";
import { createApi } from "./app.ts";
import type { Database } from "./database.ts";
import { createTestDatabase } from "./pglite.testing.ts";

let database: Database;
let api: ReturnType<typeof createApi>;

beforeEach(async () => {
  ({ database } = await createTestDatabase());
  api = createApi(database);
});

const catalog = async () => (await (await api.request("/api/catalog")).json()) as Catalog;

test("a new database holds the candles sold on 2026-12-21", async () => {
  const { store, products } = await catalog();
  expect(
    products.map(({ name, sizes }) => [name, ...sizes.map((size) => `${size.label} ${size.priceCents}`)]),
  ).toEqual([
    ["Doce Entardecer", "100 g 5000", "170 g 6500"],
    ["Calma", "100 g 5000", "170 g 6500"],
    ["Clara Manhã", "100 g 5000", "170 g 6500"],
    ["Grande Alegria", "150 g 7000"],
    ["Tesouros", "150 g 7000"],
    ["Belém", "150 g 7000"],
  ]);
  expect(products[1]?.sizes[0]?.photo).toEqual({
    src: "/assets/calma-100.jpg",
    alt: "Vela Calma de 100 g.",
    width: 1050,
    height: 1400,
  });
  expect(store).toEqual({ legalName: "", cnpj: "", address: "", email: "", whatsapp: "5548936182576", selling: false, open: false, test: false, pickupDays: null, cards: null, accounts: false });
});

test("a change shows at once; what is hidden, removed or incomplete does not", async () => {
  await database.query("UPDATE products SET published = false WHERE slug = 'tesouros'");
  await database.query(
    "UPDATE product_sizes SET price_cents = 6990 WHERE product_id = (SELECT id FROM products WHERE slug = 'belem')",
  );
  await database.query(
    "UPDATE product_sizes SET removed_at = now() WHERE label = '100 g' AND product_id = (SELECT id FROM products WHERE slug = 'calma')",
  );
  await database.query(
    "UPDATE product_sizes SET price_cents = NULL WHERE label = '170 g' AND product_id = (SELECT id FROM products WHERE slug = 'clara-manha')",
  );
  const { products } = await catalog();
  const sizes = (slug: string) => products.find((product) => product.slug === slug)?.sizes;
  expect(sizes("tesouros")).toBeUndefined();
  expect(sizes("belem")?.[0]?.priceCents).toBe(6990);
  expect(sizes("calma")?.map((size) => size.label)).toEqual(["170 g"]);
  expect(sizes("clara-manha")?.map((size) => size.label)).toEqual(["100 g"]);
});

test("the address line has only the parts that are filled in", async () => {
  await database.query("UPDATE store_settings SET city = 'Florianópolis', state = 'SC', cnpj = '11222333000181'");
  expect((await catalog()).store).toMatchObject({ address: "Florianópolis/SC", cnpj: "11.222.333/0001-81" });
  await database.query(
    "UPDATE store_settings SET street = 'Rua das Velas', number = '10', district = 'Centro', cep = '88010000'",
  );
  expect((await catalog()).store.address).toBe(
    "Rua das Velas, 10 · Centro · Florianópolis/SC · CEP 88010-000",
  );
});

test("an uploaded photo is served as WebP and kept for a year; a file of the site is not", async () => {
  const { rows } = await database.query<{ id: string }>(
    "INSERT INTO photos (data, width, height) VALUES ($1, 1, 1) RETURNING id",
    [new Uint8Array([1, 2, 3])],
  );
  const response = await api.request(`/api/photos/${rows[0]?.id}`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/webp");
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1, 2, 3]);

  const seeded = await database.query<{ id: string }>("SELECT id FROM photos WHERE path IS NOT NULL LIMIT 1");
  expect((await api.request(`/api/photos/${seeded.rows[0]?.id}`)).status).toBe(404);
  expect((await api.request("/api/photos/not-an-id")).status).toBe(404);
});
