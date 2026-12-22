import type { PanelBanner } from "@romantize/core";
import type { Database, Queries } from "../database.ts";
import { Fields } from "./fields.ts";
import { type Author, compare, writeLog } from "./log.ts";
import type { Outcome } from "./outcome.ts";
import { checkPhotos, panelPhoto } from "./photo.ts";

export async function listBanners(queries: Queries, place?: string) {
  const { rows } = await queries.query<PanelBanner>(
    `SELECT place, title, text, version, ${panelPhoto("wide_id")} AS wide, ${panelPhoto("tall_id")} AS tall
     FROM banners WHERE $1::text IS NULL OR place = $1 ORDER BY position`,
    [place ?? null],
  );
  return rows;
}

export async function readBanner(queries: Queries, place: string) {
  return (await listBanners(queries, place))[0] ?? null;
}

export async function saveBanner(
  database: Database,
  author: Author,
  place: string,
  body: Record<string, unknown>,
): Promise<Outcome<PanelBanner>> {
  const fields = new Fields();
  const title = fields.text("title", body.title, { max: 40, required: true });
  const text = fields.text("text", body.text, { max: 120 });
  const wide = typeof body.wideId === "string" ? body.wideId : null;
  const tall = typeof body.tallId === "string" ? body.tallId : null;
  return database.transaction(async (queries) => {
    await queries.query("SELECT 1 FROM banners WHERE place = $1 FOR UPDATE", [place]);
    const before = await readBanner(queries, place);
    if (!before) return { problem: "not_found" };
    if (before.version !== body.version) return { problem: "changed_elsewhere" };
    await checkPhotos(queries, fields, [
      ["wide", wide],
      ["tall", tall],
    ]);
    if (!fields.valid) return { refused: fields.problems };

    await queries.query(
      "UPDATE banners SET title = $2, text = $3, wide_id = $4, tall_id = $5, version = version + 1 WHERE place = $1",
      [place, title, text, wide, tall],
    );
    const after = (await readBanner(queries, place)) as PanelBanner;
    const flat = (banner: PanelBanner) => ({
      ...banner,
      wide: banner.wide?.id ?? null,
      tall: banner.tall?.id ?? null,
    });
    const changes = compare(flat(before), flat(after), ["title", "text", "wide", "tall"]);
    if (changes.length > 0) await writeLog(queries, author, "banner", after.title, changes);
    return { saved: after };
  });
}
