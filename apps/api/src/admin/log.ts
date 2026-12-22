import type { LogArea, LogChange, LogEntry, LogValue } from "@romantize/core";
import type { Queries } from "../database.ts";

export interface Author {
  id: string;
}

/** What differs between two versions of a record, field by field. */
export function compare<T extends object>(before: T, after: T, fields: (keyof T & string)[], size?: string) {
  const changes: LogChange[] = [];
  for (const field of fields) {
    const [from, to] = [before[field] as LogValue, after[field] as LogValue];
    if (from !== to) changes.push({ field, ...(size ? { size } : {}), from, to });
  }
  return changes;
}

/** Call it in the transaction of the change, so neither exists without the other. */
export async function writeLog(
  queries: Queries,
  author: Author,
  area: LogArea,
  subject: string,
  changes: LogChange[],
) {
  await queries.query("INSERT INTO admin_log (user_id, area, subject, changes) VALUES ($1, $2, $3, $4)", [
    author.id,
    area,
    subject,
    JSON.stringify(changes),
  ]);
}

/** The newest first, of everything or only `about` one thing. */
export async function readLog(queries: Queries, limit: number, about?: { area: LogArea; subject: string }) {
  const { rows } = await queries.query<LogEntry>(
    `SELECT admin_log.at, "user"."name" AS by, admin_log.area, admin_log.subject, admin_log.changes
     FROM admin_log JOIN "user" ON "user"."id" = admin_log.user_id
     WHERE $2::text IS NULL OR (admin_log.area = $2 AND admin_log.subject = $3)
     ORDER BY admin_log.id DESC LIMIT $1`,
    [limit, about?.area ?? null, about?.subject ?? null],
  );
  return rows;
}
