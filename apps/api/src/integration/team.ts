import { createHash } from "node:crypto";
import type { Store } from "../store/store.ts";
import { noteMessage } from "./messages.ts";
import { post } from "./outbox.ts";
import type { Integration } from "./settings.ts";

/**
 * Who uses the panel, also who left, so that superbaileys finds the owner of a sale by its `requestedById`. Customers
 * are in another table. Whoever was invited and did not accept has no id yet.
 */
export async function listTeam({ database }: Pick<Store, "database">) {
  const { rows } = await database.query<{ id: string; name: string; email: string; active: boolean }>(
    `SELECT "id", "name", "email", "role" IS NOT DISTINCT FROM 'staff' AS active FROM "user" ORDER BY "createdAt", "id"`,
  );
  return { people: rows };
}

/**
 * Tells superbaileys that the list changed, until it accepts, for 3 days. It compares the list itself, so whatever
 * changes it is told, the command of the server too, and only once it can be read. False when superbaileys was silent.
 */
export async function tellTeam(store: Store, { send }: Pick<Integration, "send">): Promise<boolean> {
  if (!send) return true;
  const { database } = store;
  const seen = createHash("sha256").update(JSON.stringify(await listTeam(store))).digest("hex");
  await database.query(
    `UPDATE integration_state SET team_seen = $1, team_version = team_version + 1, team_attempts = 0, team_next_at = now(),
       team_failing_since = NULL, team_stopped = false WHERE team_seen IS DISTINCT FROM $1`,
    [seen],
  );
  // The next try is 1, 2, 4... minutes later, up to an hour, as of an order.
  const { rows } = await database.query<{ version: number; late: boolean }>(
    `UPDATE integration_state SET team_attempts = team_attempts + 1, team_failing_since = COALESCE(team_failing_since, now()),
       team_next_at = now() + least(60, power(2, least(team_attempts, 6))) * interval '1 minute'
     WHERE team_accepted < team_version AND team_next_at <= now() AND NOT team_stopped
     RETURNING team_version AS version, team_failing_since < now() - interval '3 days' AS late`,
  );
  if (!rows[0]) return true;
  const { version, late } = rows[0];
  const id = `team_${version}`;
  const { accepted, problem, stop } = await post(send, id, { type: "team.changed", timestamp: new Date().toISOString(), data: {} });
  if (accepted) await database.query("UPDATE integration_state SET team_accepted = greatest(team_accepted, $1)", [version]);
  // Not when it changed meanwhile, which already started it again.
  else if (late) await database.query("UPDATE integration_state SET team_stopped = true WHERE team_version = $1", [version]);
  await noteMessage(database, { direction: "out", id, type: "team.changed", subject: "", version, result: accepted ? "sent" : "failed", problem });
  return !stop;
}

/** Starts again what stopped or waits, because a person asked. */
export const retryTeam = ({ database }: Pick<Store, "database">) =>
  database.query("UPDATE integration_state SET team_attempts = 0, team_next_at = now(), team_failing_since = NULL, team_stopped = false");
