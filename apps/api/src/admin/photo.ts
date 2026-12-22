import type { PanelPhoto } from "@romantize/core";
import sharp from "sharp";
import { photoSrc } from "../catalog.ts";
import type { Queries } from "../database.ts";
import type { Fields } from "./fields.ts";

export const maxPhotoBytes = 15_000_000;
const maxPixels = 50_000_000;
/** The longest side a photo is kept at. A banner fills a whole computer screen. */
export const longestSide = { candle: 1600, banner: 2400 };

// A large photo takes up to 250 MB while it is read, and the container has 512 MB.
sharp.concurrency(1);
sharp.cache(false);
let last: Promise<unknown> = Promise.resolve();

export type PhotoProblem = "not_an_image" | "too_large";

/** Makes the file the site serves: upright, no larger than `longest`, without location or any other metadata. */
export function preparePhoto(file: Uint8Array, longest = longestSide.candle) {
  const turn = last.then(() => convert(file, longest));
  last = turn.catch(() => {});
  return turn;
}

async function convert(file: Uint8Array, longest: number) {
  const options = { limitInputPixels: maxPixels, sequentialRead: true } as const;
  try {
    const { format, width, height } = await sharp(file, { ...options, limitInputPixels: false }).metadata();
    if (!["jpeg", "png", "webp"].includes(format)) return { problem: "not_an_image" as const };
    if (width * height > maxPixels) return { problem: "too_large" as const };
    const { data, info } = await sharp(file, options)
      .rotate()
      .resize({ width: longest, height: longest, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return { problem: "not_an_image" as const };
  }
}

export async function storePhoto(
  queries: Queries,
  file: Uint8Array,
  longest?: number,
): Promise<PanelPhoto | PhotoProblem> {
  const photo = await preparePhoto(file, longest);
  if ("problem" in photo) return photo.problem as PhotoProblem;
  const { rows } = await queries.query<{ id: string }>(
    "INSERT INTO photos (data, width, height) VALUES ($1, $2, $3) RETURNING id",
    [photo.data, photo.width, photo.height],
  );
  const id = rows[0]?.id ?? "";
  return { id, src: `/api/photos/${id}`, width: photo.width, height: photo.height };
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Refuses, field by field, each photo of a form that is not stored. */
export async function checkPhotos(queries: Queries, fields: Fields, photos: [field: string, id: string | null][]) {
  const ids = photos.flatMap(([, id]) => (id && uuid.test(id) ? [id] : []));
  const { rows } = await queries.query<{ id: string }>("SELECT id FROM photos WHERE id = ANY($1::uuid[])", [ids]);
  const found = new Set(rows.map((row) => row.id));
  for (const [field, id] of photos) if (id && !found.has(id)) fields.refuse(field, "invalid");
}

/** The photo a column points at, as the panel shows it, or null. */
export const panelPhoto = (column: string) => `(SELECT json_build_object(
  'id', photos.id, 'src', ${photoSrc()}, 'width', photos.width, 'height', photos.height)
  FROM photos WHERE photos.id = ${column})`;
