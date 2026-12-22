import { type LogChange, type PanelProduct, type PanelSize, parsePrice } from "@romantize/core";
import type { Database, Queries } from "../database.ts";
import { Fields, wholeNumber } from "./fields.ts";
import { type Author, compare, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";
import { checkPhotos, panelPhoto } from "./photo.ts";
import { freeSlug } from "./slug.ts";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const maxSizes = 10;
const maxPhotos = 10;

export async function listProducts(queries: Queries, id?: string) {
  const { rows } = await queries.query<PanelProduct>(
    `SELECT products.id, products.collection, products.name, products.scent, products.mood,
       products.description, products.published, products.tracks_stock AS "tracksStock", products.version,
       COALESCE(json_agg(json_build_object(
         'id', product_sizes.id,
         'label', product_sizes.label,
         'priceCents', product_sizes.price_cents,
         'weightG', product_sizes.weight_g,
         'lengthCm', product_sizes.length_cm,
         'widthCm', product_sizes.width_cm,
         'heightCm', product_sizes.height_cm,
         'burnHours', product_sizes.burn_hours,
         'photo', ${panelPhoto("product_sizes.photo_id")},
         'photoAlt', product_sizes.photo_alt,
         'stock', product_sizes.stock
       ) ORDER BY product_sizes.position) FILTER (WHERE product_sizes.id IS NOT NULL), '[]') AS sizes,
       (SELECT COALESCE(json_agg(
           (${panelPhoto("product_photos.photo_id")})::jsonb || jsonb_build_object('alt', product_photos.alt)
           ORDER BY product_photos.position), '[]')
         FROM product_photos WHERE product_photos.product_id = products.id) AS photos
     FROM products
     JOIN collections ON collections.id = products.collection
     LEFT JOIN product_sizes ON product_sizes.product_id = products.id AND product_sizes.removed_at IS NULL
     WHERE $1::uuid IS NULL OR products.id = $1
     GROUP BY products.id, collections.id
     ORDER BY collections.position, products.position`,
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
  return database.transaction(async (queries) => {
    const collection = await findCollection(queries, body.collection);
    if (!collection) fields.refuse("collection", "required");
    if (!fields.valid) return { refused: fields.problems };
    // One at a time, so two new products never get the same place or address.
    await queries.query("LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE");
    const slugs = await queries.query<{ slug: string }>("SELECT slug FROM products");
    const slug = freeSlug(name, new Set(slugs.rows.map((row) => row.slug)));
    const { rows } = await queries.query<{ id: string }>(
      `INSERT INTO products (slug, collection, name, position)
       SELECT $1, $2, $3, COALESCE(max(position), 0) + 1 FROM products WHERE collection = $2 RETURNING id`,
      [slug, collection?.id, name],
    );
    await writeLog(queries, author, "product", name, [{ field: "created", from: null, to: true }]);
    return { saved: (await readProduct(queries, rows[0]?.id ?? "")) as PanelProduct };
  });
}

/** The id and name of a collection, by an id that came from outside. */
async function findCollection(queries: Queries, id: unknown) {
  if (typeof id !== "string") return null;
  const { rows } = await queries.query<{ name: string }>("SELECT name FROM collections WHERE id = $1", [id]);
  return rows[0] ? { id, name: rows[0].name } : null;
}

type NewSize = Omit<PanelSize, "id" | "photo" | "stock" | "burnHours"> & {
  id: string | null;
  photoId: string | null;
  /** Undefined keeps what is stored. */
  burnHours: number | null | undefined;
};

function readForm(body: Record<string, unknown>) {
  const fields = new Fields();
  const published = body.published === true;
  const product = {
    name: fields.text("name", body.name, { max: 60, required: true }),
    scent: fields.text("scent", body.scent, { max: 80 }),
    mood: fields.text("mood", body.mood, { max: 120 }),
    description:
      body.description === undefined
        ? undefined
        : fields.paragraphs("description", body.description, { max: 1500 }),
    published,
    tracksStock: typeof body.tracksStock === "boolean" ? body.tracksStock : undefined,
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
    const result = {
      id,
      label,
      priceCents: fields.parsed(key("price"), size.price, parsePrice),
      weightG: fields.parsed(key("weight"), size.weight, wholeNumber(1, 30_000)),
      lengthCm: fields.parsed(key("length"), size.length, wholeNumber(1, 100)),
      widthCm: fields.parsed(key("width"), size.width, wholeNumber(1, 100)),
      heightCm: fields.parsed(key("height"), size.height, wholeNumber(1, 100)),
      burnHours:
        size.burnHours === undefined
          ? undefined
          : fields.parsed(key("burnHours"), size.burnHours, wholeNumber(1, 500)),
      photoId,
      photoAlt: fields.text(key("photoAlt"), size.photoAlt, { max: 200, required: published }),
    };
    if (published && result.priceCents === null) fields.refuse(key("price"), "required");
    if (published && !photoId) fields.refuse(key("photo"), "required");
    return result;
  });

  const extra: unknown[] | undefined = Array.isArray(body.photos) ? body.photos : undefined;
  if (extra && extra.length > maxPhotos) fields.refuse("photos", "invalid");
  const photos = extra?.slice(0, maxPhotos).map((item, index) => {
    const photo = (item ?? {}) as Record<string, unknown>;
    const photoId = typeof photo.photoId === "string" ? photo.photoId : null;
    if (!photoId) fields.refuse(`photos.${index}.photo`, "required");
    return { photoId, alt: fields.text(`photos.${index}.alt`, photo.alt, { max: 200, required: published }) };
  });
  return { fields, product, sizes, photos };
}

export async function saveProduct(
  database: Database,
  author: Author,
  id: string,
  body: Record<string, unknown>,
): Promise<Outcome<PanelProduct>> {
  if (!uuid.test(id)) return { problem: "not_found" };
  const { fields, product, sizes, photos } = readForm(body);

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
    await checkPhotos(queries, fields, [
      ...sizes.map((size, index): [string, string | null] => [`sizes.${index}.photo`, size.photoId]),
      ...(photos ?? []).map((photo, index): [string, string | null] => [`photos.${index}.photo`, photo.photoId]),
    ]);
    const from = await findCollection(queries, before.collection);
    const to = body.collection === undefined ? from : await findCollection(queries, body.collection);
    if (!to) fields.refuse("collection", "required");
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
        size.burnHours === undefined ? (current.get(size.id ?? "")?.burnHours ?? null) : size.burnHours,
      ];
      await queries.query(
        size.id
          ? `UPDATE product_sizes SET label = $1, price_cents = $2, weight_g = $3, length_cm = $4, width_cm = $5,
               height_cm = $6, photo_id = $7, photo_alt = $8, position = $9, burn_hours = $10
               WHERE id = $11`
          : `INSERT INTO product_sizes (label, price_cents, weight_g, length_cm, width_cm, height_cm, photo_id,
               photo_alt, position, burn_hours, product_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [...values, size.id ?? id],
      );
    }
    if (photos) {
      await queries.query("DELETE FROM product_photos WHERE product_id = $1", [id]);
      for (const [index, { photoId, alt }] of photos.entries()) {
        await queries.query(
          "INSERT INTO product_photos (product_id, position, photo_id, alt) VALUES ($1, $2, $3, $4)",
          [id, index + 1, photoId, alt],
        );
      }
    }
    if (to && to.id !== before.collection) {
      await queries.query(
        `UPDATE products SET collection = $2,
           position = (SELECT COALESCE(max(position), 0) + 1 FROM products WHERE collection = $2) WHERE id = $1`,
        [id, to.id],
      );
    }
    await queries.query(
      `UPDATE products SET name = $2, scent = $3, mood = $4, published = $5, description = COALESCE($6, description),
         tracks_stock = COALESCE($7, tracks_stock), version = version + 1, updated_at = now() WHERE id = $1`,
      [
        id,
        product.name,
        product.scent,
        product.mood,
        product.published,
        product.description ?? null,
        product.tracksStock ?? null,
      ],
    );

    const after = (await readProduct(queries, id)) as PanelProduct;
    const changes = productChanges(before, after);
    if (from && to && from.id !== to.id) changes.push({ field: "collection", from: from.name, to: to.name });
    if (changes.length > 0) await writeLog(queries, author, "product", after.name, changes);
    return { saved: after };
  });
}

function productChanges(before: PanelProduct, after: PanelProduct) {
  const changes: LogChange[] = compare(before, after, ["name", "scent", "mood", "description", "published", "tracksStock"]);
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
        ["label", "priceCents", "weightG", "lengthCm", "widthCm", "heightCm", "burnHours", "photo", "photoAlt"],
        previous.label,
      ),
    );
  }
  for (const size of old.values()) {
    changes.push({ field: "sizeRemoved", size: size.label, from: size.priceCents, to: null });
  }
  const extra = ({ photos }: PanelProduct) => JSON.stringify(photos.map(({ id, alt }) => [id, alt]));
  if (extra(before) !== extra(after)) {
    changes.push({ field: "photos", from: before.photos.length, to: after.photos.length });
  }
  const order = (product: PanelProduct) =>
    product.sizes.filter((size) => before.sizes.some((other) => other.id === size.id)).map((size) => size.id);
  const remaining = order(before).filter((id) => after.sizes.some((size) => size.id === id));
  if (order(after).join() !== remaining.join()) {
    changes.push({ field: "sizeOrder", from: null, to: after.sizes.map((size) => size.label).join(", ") });
  }
  return changes;
}
