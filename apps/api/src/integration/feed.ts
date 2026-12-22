import { record } from "../store/outside.ts";
import { WrongField } from "../store/sales.ts";
import type { Store } from "../store/store.ts";
import { takeMessage } from "./inbox.ts";
import type { Integration } from "./settings.ts";

const answerTime = 15_000;
const mostPages = 20;

/** What superbaileys answered is of no use, said for the team to read. */
class FeedProblem extends Error {}

/**
 * Every 10 minutes, asks superbaileys what changed after the last point, and takes each change as if it had
 * come as a message. This is how a message that never arrived is found. The point moves only after its page was taken.
 */
export async function readFeed(store: Store, { feed }: Pick<Integration, "feed">, until: number) {
  if (!feed) return;
  const { rows } = await store.database.query<{ next: string | null }>(
    `UPDATE integration_state SET feed_asked_at = now()
     WHERE feed_asked_at IS NULL OR feed_asked_at <= now() - interval '10 minutes' RETURNING feed_next AS next`,
  );
  if (!rows[0]) return;
  let after = rows[0].next;
  try {
    for (let page = 0; page < mostPages && Date.now() < until; page++) {
      const { changes, next } = await ask(feed, after);
      for (const change of changes) {
        // It is listed with what is wrong in it, and the others go on.
        await takeMessage(store, change, { direction: "read", id: "" }).catch((error: unknown) => {
          if (!(error instanceof WrongField)) throw error;
        });
      }
      if (changes.length > 0 && next === after) throw new FeedProblem("o ponto da releitura não avançou");
      await store.database.query("UPDATE integration_state SET feed_next = $1, feed_read_at = now(), feed_problem = ''", [next]);
      if (changes.length === 0) return;
      after = next;
    }
    // There is more, so the next round goes on without waiting.
    await store.database.query("UPDATE integration_state SET feed_asked_at = NULL");
  } catch (error) {
    const problem = error instanceof FeedProblem ? error.message : "a loja não conseguiu guardar o que leu";
    await store.database.query("UPDATE integration_state SET feed_problem = $1", [problem]);
    if (!(error instanceof FeedProblem)) throw error;
  }
}

async function ask({ url, key }: NonNullable<Integration["feed"]>, after: string | null) {
  const address = new URL(url);
  if (after !== null) address.searchParams.set("after", after);
  let response: Response;
  let text: string;
  try {
    response = await fetch(address, {
      headers: { accept: "application/json", authorization: `Bearer ${key}` },
      // The key would go to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(answerTime),
    });
    text = await response.text();
  } catch {
    throw new FeedProblem("sem resposta");
  }
  if (!response.ok) throw new FeedProblem(`resposta ${response.status}`);
  const { changes, next } = record(parse(text));
  if (!Array.isArray(changes) || typeof next !== "string" || next.length > 1000) {
    throw new FeedProblem("resposta em outro formato");
  }
  return { changes: changes as unknown[], next };
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
