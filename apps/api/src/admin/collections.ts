import type { PanelCollection } from "@romantize/core";
import type { Database, Queries } from "../database.ts";
import { Fields } from "./fields.ts";
import { type Author, compare, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";
import { checkPhotos, panelPhoto } from "./photo.ts";
import { freeSlug } from "./slug.ts";

const photoColumns = {
  homeWide: "home_wide_id",
  homeTall: "home_tall_id",
  pageWide: "page_wide_id",
  pageTall: "page_tall_id",
} as const;
const photoFields = Object.keys(photoColumns) as (keyof typeof photoColumns)[];

export async function listCollections(queries: Queries, id?: string) {
  // A candle is on the site when it is published with a size that has a price and a photo.
  const { rows } = await queries.query<PanelCollection>(
    `SELECT id, slug, name, text, version,
       (SELECT count(*)::int FROM products WHERE products.collection = collections.id AND products.published
          AND EXISTS (SELECT 1 FROM product_sizes WHERE product_id = products.id AND removed_at IS NULL
            AND price_cents IS NOT NULL AND photo_id IS NOT NULL)) AS "onSite",
       ${photoFields.map((field) => `${panelPhoto(photoColumns[field])} AS "${field}"`).join(", ")}
     FROM collections WHERE $1::text IS NULL OR id = $1 ORDER BY position`,
    [id ?? null],
  );
  return rows;
}

export async function readCollection(queries: Queries, id: string) {
  return (await listCollections(queries, id))[0] ?? null;
}

/** One change of collections at a time, so names, addresses and places never collide. */
const lock = (queries: Queries) => queries.query("LOCK TABLE collections IN SHARE ROW EXCLUSIVE MODE");

async function checkName(queries: Queries, fields: Fields, name: string, id: string | null) {
  const { rows } = await queries.query(
    "SELECT 1 FROM collections WHERE lower(name) = lower($1) AND id IS DISTINCT FROM $2",
    [name, id],
  );
  if (rows.length > 0) fields.refuse("name", "duplicate");
}

/** Starts a collection without candles, so off the site, last in the order. */
export async function createCollection(
  database: Database,
  author: Author,
  body: Record<string, unknown>,
): Promise<Outcome<PanelCollection>> {
  const fields = new Fields();
  const name = fields.text("name", body.name, { max: 40, required: true });
  return database.transaction(async (queries) => {
    await lock(queries);
    await checkName(queries, fields, name, null);
    if (!fields.valid) return { refused: fields.problems };
    const slugs = await queries.query<{ slug: string }>("SELECT slug FROM collections");
    // `natal` stands for the first Christmas collection in filter links shared before it had an address.
    const slug = freeSlug(name, new Set(["natal", ...slugs.rows.map((row) => row.slug)]), "colecao");
    const { rows } = await queries.query<{ id: string }>(
      `INSERT INTO collections (slug, name, position)
       SELECT $1, $2, COALESCE(max(position), 0) + 1 FROM collections RETURNING id`,
      [slug, name],
    );
    await writeLog(queries, author, "collection", name, [{ field: "created", from: null, to: true }]);
    return { saved: (await readCollection(queries, rows[0]?.id ?? "")) as PanelCollection };
  });
}

export async function saveCollection(
  database: Database,
  author: Author,
  id: string,
  body: Record<string, unknown>,
): Promise<Outcome<PanelCollection>> {
  const fields = new Fields();
  const name = fields.text("name", body.name, { max: 40, required: true });
  const text = fields.text("text", body.text, { max: 80 });
  const photos = photoFields.map((field): [string, string | null] => {
    const photoId = body[`${field}Id`];
    return [field, typeof photoId === "string" ? photoId : null];
  });
  return database.transaction(async (queries) => {
    await lock(queries);
    const before = await readCollection(queries, id);
    if (!before) return { problem: "not_found" };
    if (before.version !== body.version) return { problem: "changed_elsewhere" };
    await checkName(queries, fields, name, id);
    await checkPhotos(queries, fields, photos);
    if (!fields.valid) return { refused: fields.problems };

    await queries.query(
      `UPDATE collections SET name = $2, text = $3, home_wide_id = $4, home_tall_id = $5, page_wide_id = $6,
         page_tall_id = $7, version = version + 1 WHERE id = $1`,
      [id, name, text, ...photos.map(([, photoId]) => photoId)],
    );
    const after = (await readCollection(queries, id)) as PanelCollection;
    const flat = (collection: PanelCollection) => ({
      name: collection.name,
      text: collection.text,
      ...Object.fromEntries(photoFields.map((field) => [field, collection[field]?.id ?? null])),
    });
    const changes = compare(flat(before), flat(after), ["name", "text", ...photoFields] as ("name" | "text")[]);
    if (changes.length > 0) await writeLog(queries, author, "collection", after.name, changes);
    return { saved: after };
  });
}

/** Saves the new order, unless the one the person was looking at is no longer the order. */
export async function orderCollections(
  database: Database,
  author: Author,
  body: Record<string, unknown>,
): Promise<Outcome<PanelCollection[]>> {
  const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
  const [ids, expected] = [list(body.ids), list(body.expected)];
  return database.transaction(async (queries) => {
    await lock(queries);
    const before = (await listCollections(queries)).map(({ id }) => id);
    const same = JSON.stringify(before) === JSON.stringify(expected);
    const complete = JSON.stringify([...ids].sort()) === JSON.stringify([...before].sort());
    if (!same || !complete) return { problem: "changed_elsewhere" };
    for (const [index, id] of ids.entries()) {
      await queries.query("UPDATE collections SET position = $2 WHERE id = $1", [id, index + 1]);
    }
    const after = await listCollections(queries);
    if (ids.join() !== before.join()) {
      const order = after.map(({ name }) => name).join(", ");
      await writeLog(queries, author, "collection", "", [{ field: "collectionOrder", from: null, to: order }]);
    }
    return { saved: after };
  });
}
