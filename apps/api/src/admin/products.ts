import {
  collections,
  type LogChange,
  type PanelProduct,
  type PanelSize,
} from "@romantize/core";
import { photoSrc } from "../catalog.ts";
import type { Database, Queries } from "../database.ts";
import { Fields, parsePrice, wholeNumber } from "./fields.ts";
import { type Author, compare, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const maxSizes = 10;

export async function listProducts(queries: Queries, id?: string) {
  const { rows } = await queries.query<PanelProduct>(
    `SELECT products.id, products.collection, products.name, products.scent, products.mood,
       products.published, products.version,
       COALESCE(json_agg(json_build_object(
         'id', product_sizes.id,
         'label', product_sizes.label,
         'priceCents', product_sizes.price_cents,
         'weightG', product_sizes.weight_g,
         'lengthCm', product_sizes.length_cm,
         'widthCm', product_sizes.width_cm,
         'heightCm', product_sizes.height_cm,
         'photo', CASE WHEN photos.id IS NOT NULL THEN json_build_object(
           'id', photos.id, 'src', ${photoSrc}, 'width', photos.width, 'height', photos.height
         ) END,
         'photoAlt', product_sizes.photo_alt,
         'stock', product_sizes.stock
       ) ORDER BY product_sizes.position) FILTER (WHERE product_sizes.id IS NOT NULL), '[]') AS sizes
     FROM products
     LEFT JOIN product_sizes ON product_sizes.product_id = products.id AND product_sizes.removed_at IS NULL
     LEFT JOIN photos ON photos.id = product_sizes.photo_id
     WHERE $1::uuid IS NULL OR products.id = $1
     GROUP BY products.id
     ORDER BY products.collection, products.position`,
    [id ?? null],
  );
  return rows;
}

export async function readProduct(queries: Queries, id: string) {
  if (!uuid.test(id)) return null;
  return (await listProducts(queries, id))[0] ?? null;
}

/** Starts a product off the site, last in its collection. */
export async function createProduct(
  database: Database,
  author: Author,
  body: Record<string, unknown>,
): Promise<Outcome<PanelProduct>> {
  const fields = new Fields();
  const name = fields.text("name", body.name, { max: 60, required: true });
  const collection = collections.find((option) => option === body.collection);
  if (!collection) fields.refuse("collection", "required");
  if (!fields.valid) return { refused: fields.problems };

  return database.transaction(async (queries) => {
    // One at a time, so two new products never get the same place or address.
    await queries.query("LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE");
    const slugs = await queries.query<{ slug: string }>("SELECT slug FROM products");
    const slug = freeSlug(name, new Set(slugs.rows.map((row) => row.slug)));
    const { rows } = await queries.query<{ id: string }>(
      `INSERT INTO products (slug, collection, name, position)
       SELECT $1, $2, $3, COALESCE(max(position), 0) + 1 FROM products WHERE collection = $2 RETURNING id`,
      [slug, collection, name],
    );
    await writeLog(queries, author, "product", name, [{ field: "created", from: null, to: true }]);
    return { saved: (await readProduct(queries, rows[0]?.id ?? "")) as PanelProduct };
  });
}

function freeSlug(name: string, taken: Set<string>) {
  const base =
    name
      .normalize("NFD")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/[\s-]+/g, "-") || "vela";
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

type NewSize = Omit<PanelSize, "id" | "photo" | "stock"> & { id: string | null; photoId: string | null };

function readForm(body: Record<string, unknown>) {
  const fields = new Fields();
  const published = body.published === true;
  const product = {
    name: fields.text("name", body.name, { max: 60, required: true }),
    scent: fields.text("scent", body.scent, { max: 80 }),
    mood: fields.text("mood", body.mood, { max: 120 }),
    published,
  };
  const list: unknown[] = Array.isArray(body.sizes) ? body.sizes : [];
  if (list.length > maxSizes) fields.refuse("sizes", "invalid");
  if (published && list.length === 0) fields.refuse("sizes", "required");

  const labels = new Set<string>();
  const sizes = list.slice(0, maxSizes).map((item, index): NewSize => {
    const size = (item ?? {}) as Record<string, unknown>;
    const key = (name: string) => `sizes.${index}.${name}`;
    const label = fields.text(key("label"), size.label, { max: 20, required: true });
    if (labels.has(label.toLowerCase())) fields.refuse(key("label"), "duplicate");
    labels.add(label.toLowerCase());
    const id = typeof size.id === "string" ? size.id : null;
    const photoId = typeof size.photoId === "string" ? size.photoId : null;
    if (photoId && !uuid.test(photoId)) fields.refuse(key("photo"), "invalid");
    const result = {
      id,
      label,
      priceCents: fields.parsed(key("price"), size.price, parsePrice),
      weightG: fields.parsed(key("weight"), size.weight, wholeNumber(1, 30_000)),
      lengthCm: fields.parsed(key("length"), size.length, wholeNumber(1, 100)),
      widthCm: fields.parsed(key("width"), size.width, wholeNumber(1, 100)),
      heightCm: fields.parsed(key("height"), size.height, wholeNumber(1, 100)),
      photoId,
      photoAlt: fields.text(key("photoAlt"), size.photoAlt, { max: 200, required: published }),
    };
    if (published && result.priceCents === null) fields.refuse(key("price"), "required");
    if (published && !photoId) fields.refuse(key("photo"), "required");
    return result;
  });
  return { fields, product, sizes };
}

export async function saveProduct(
  database: Database,
  author: Author,
  id: string,
  body: Record<string, unknown>,
): Promise<Outcome<PanelProduct>> {
  if (!uuid.test(id)) return { problem: "not_found" };
  const { fields, product, sizes } = readForm(body);

  return database.transaction(async (queries) => {
    await queries.query("SELECT 1 FROM products WHERE id = $1 FOR UPDATE", [id]);
    const before = await readProduct(queries, id);
    if (!before) return { problem: "not_found" };
    if (before.version !== body.version) return { problem: "changed_elsewhere" };

    const current = new Map(before.sizes.map((size) => [size.id, size]));
    const kept = new Set<string>();
    for (const size of sizes) {
      if (!size.id) continue;
      // The version matches, so an unknown or repeated size is not something the panel sends.
      if (!current.has(size.id) || kept.has(size.id)) fields.refuse("sizes", "invalid");
      kept.add(size.id);
    }
    const photoIds = [...new Set(sizes.flatMap((size) => (size.photoId ? [size.photoId] : [])))];
    if (fields.valid && photoIds.length > 0) {
      const { rows } = await queries.query<{ id: string }>("SELECT id FROM photos WHERE id = ANY($1::uuid[])", [
        photoIds,
      ]);
      const found = new Set(rows.map((row) => row.id));
      sizes.forEach((size, index) => {
        if (size.photoId && !found.has(size.photoId)) fields.refuse(`sizes.${index}.photo`, "invalid");
      });
    }
    if (!fields.valid) return { refused: fields.problems };

    // Every label is freed first, so two sizes can trade names. A removed size gets its own back.
    await queries.query(
      "UPDATE product_sizes SET label = id::text WHERE product_id = $1 AND removed_at IS NULL",
      [id],
    );
    for (const size of before.sizes) {
      if (kept.has(size.id)) continue;
      await queries.query("UPDATE product_sizes SET removed_at = now(), label = $2 WHERE id = $1", [
        size.id,
        size.label,
      ]);
    }
    for (const [index, size] of sizes.entries()) {
      const values = [
        size.label,
        size.priceCents,
        size.weightG,
        size.lengthCm,
        size.widthCm,
        size.heightCm,
        size.photoId,
        size.photoAlt,
        index + 1,
      ];
      await queries.query(
        size.id
          ? `UPDATE product_sizes SET label = $1, price_cents = $2, weight_g = $3, length_cm = $4, width_cm = $5,
               height_cm = $6, photo_id = $7, photo_alt = $8, position = $9 WHERE id = $10`
          : `INSERT INTO product_sizes (label, price_cents, weight_g, length_cm, width_cm, height_cm, photo_id,
               photo_alt, position, product_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [...values, size.id ?? id],
      );
    }
    await queries.query(
      `UPDATE products SET name = $2, scent = $3, mood = $4, published = $5, version = version + 1,
         updated_at = now() WHERE id = $1`,
      [id, product.name, product.scent, product.mood, product.published],
    );

    const after = (await readProduct(queries, id)) as PanelProduct;
    const changes = productChanges(before, after);
    if (changes.length > 0) await writeLog(queries, author, "product", after.name, changes);
    return { saved: after };
  });
}

function productChanges(before: PanelProduct, after: PanelProduct) {
  const changes: LogChange[] = compare(before, after, ["name", "scent", "mood", "published"]);
  const old = new Map(before.sizes.map((size) => [size.id, size]));
  const flat = (size: PanelSize) => ({ ...size, photo: size.photo?.id ?? null });
  for (const size of after.sizes) {
    const previous = old.get(size.id);
    old.delete(size.id);
    if (!previous) {
      changes.push({ field: "sizeAdded", size: size.label, from: null, to: size.priceCents });
      continue;
    }
    changes.push(
      ...compare(
        flat(previous),
        flat(size),
        ["label", "priceCents", "weightG", "lengthCm", "widthCm", "heightCm", "photo", "photoAlt"],
        previous.label,
      ),
    );
  }
  for (const size of old.values()) {
    changes.push({ field: "sizeRemoved", size: size.label, from: size.priceCents, to: null });
  }
  const order = (product: PanelProduct) =>
    product.sizes.filter((size) => before.sizes.some((other) => other.id === size.id)).map((size) => size.id);
  const remaining = order(before).filter((id) => after.sizes.some((size) => size.id === id));
  if (order(after).join() !== remaining.join()) {
    changes.push({ field: "sizeOrder", from: null, to: after.sizes.map((size) => size.label).join(", ") });
  }
  return changes;
}
