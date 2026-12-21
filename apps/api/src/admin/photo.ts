import type { PanelPhoto } from "@romantize/core";
import sharp from "sharp";
import type { Queries } from "../database.ts";

export const maxPhotoBytes = 15_000_000;
const maxPixels = 50_000_000;
const longestSide = 1600;

// A large photo takes up to 250 MB while it is read, and the container has 512 MB.
sharp.concurrency(1);
sharp.cache(false);
let last: Promise<unknown> = Promise.resolve();

export type PhotoProblem = "not_an_image" | "too_large";

/** Makes the file the site serves: upright, at most 1600 px, without location or any other metadata. */
export function preparePhoto(file: Uint8Array) {
  const turn = last.then(() => convert(file));
  last = turn.catch(() => {});
  return turn;
}

async function convert(file: Uint8Array) {
  const options = { limitInputPixels: maxPixels, sequentialRead: true } as const;
  try {
    const { format, width, height } = await sharp(file, { ...options, limitInputPixels: false }).metadata();
    if (!["jpeg", "png", "webp"].includes(format)) return { problem: "not_an_image" as const };
    if (width * height > maxPixels) return { problem: "too_large" as const };
    const { data, info } = await sharp(file, options)
      .rotate()
      .resize({ width: longestSide, height: longestSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return { problem: "not_an_image" as const };
  }
}

export async function storePhoto(queries: Queries, file: Uint8Array): Promise<PanelPhoto | PhotoProblem> {
  const photo = await preparePhoto(file);
  if ("problem" in photo) return photo.problem as PhotoProblem;
  const { rows } = await queries.query<{ id: string }>(
    "INSERT INTO photos (data, width, height) VALUES ($1, $2, $3) RETURNING id",
    [photo.data, photo.width, photo.height],
  );
  const id = rows[0]?.id ?? "";
  return { id, src: `/api/photos/${id}`, width: photo.width, height: photo.height };
}
