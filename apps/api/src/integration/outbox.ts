import { readSettings } from "../admin/settings.ts";
import { compose } from "../store/emails.ts";
import { queueEmail } from "../store/outbox.ts";
import type { Store } from "../store/store.ts";
import { noteMessage } from "./messages.ts";
import { describeOrder, lockChanges } from "./orders.ts";
import type { Integration } from "./settings.ts";
import { sign } from "./signature.ts";

const answerTime = 15_000;
const mostInARound = 20;

interface Due {
  order_id: string;
  number: number;
  version: number;
  late: boolean;
}

/**
 * Tells superbaileys how each changed order is now, until it accepts. False when it was silent or asked for
 * less, and the rest is left for later.
 */
export async function sendOrders(store: Store, { send }: Pick<Integration, "send">, until: number): Promise<boolean> {
  // A real order with nowhere to go waits for the address.
  if (!send && !store.test) return true;
  await findChanged(store);
  for (let count = 0; count < mostInARound && Date.now() < until; count++) {
    const due = await takeDue(store, send !== null);
    if (!due) return true;
    const order = await describeOrder(store, store.database, due.order_id, due.version);
    const about = { direction: "out" as const, id: `order_${due.number}_${due.version}`, type: "order.changed", subject: String(due.number), version: due.version };
    if (!send) {
      await accept(store, due, true);
      await noteMessage(store.database, { ...about, result: "simulated" });
      continue;
    }
    const answer = await post(send, about.id, { type: "order.changed", timestamp: new Date().toISOString(), data: order });
    if (answer.accepted) {
      await accept(store, due, false);
      await noteMessage(store.database, { ...about, result: "sent" });
      continue;
    }
    await noteMessage(store.database, { ...about, result: "failed", problem: answer.problem });
    await fail(store, due, answer.problem);
    if (answer.stop) return false;
  }
  return true;
}

/** Notes the orders that changed. A new change starts again what had stopped. */
const findChanged = (store: Store) =>
  store.database.transaction(async (queries) => {
    await lockChanges(queries);
    await queries.query(
      `INSERT INTO order_sends (order_id, version)
       SELECT order_id, max(version) FROM order_changes
       WHERE version > COALESCE((SELECT max(version) FROM order_sends), 0) GROUP BY order_id
       ON CONFLICT (order_id) DO UPDATE SET version = EXCLUDED.version, attempts = 0, next_at = now(),
         failing_since = NULL, stopped_at = NULL, problem = ''`,
    );
  });

/** Takes the oldest change whose time has come, and sets its next try: 1, 2, 4... minutes later, up to an hour. */
async function takeDue({ database }: Store, real: boolean): Promise<Due | null> {
  const { rows } = await database.query<Due>(
    `UPDATE order_sends SET attempts = attempts + 1, failing_since = COALESCE(failing_since, now()),
       next_at = now() + least(60, power(2, least(attempts, 6))) * interval '1 minute'
     FROM orders WHERE orders.id = order_sends.order_id AND order_sends.order_id = (
       SELECT order_id FROM order_sends
       WHERE (accepted IS NULL OR accepted < version OR (simulated AND $1)) AND stopped_at IS NULL AND next_at <= now()
       ORDER BY version LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING order_sends.order_id, orders.number, order_sends.version::float8 AS version,
       COALESCE(order_sends.failing_since < now() - interval '3 days', false) AS late`,
    [real],
  );
  return rows[0] ?? null;
}

async function accept({ database }: Store, { order_id: id, version }: Due, simulated: boolean) {
  await database.query(
    `UPDATE order_sends SET accepted = $2, simulated = $3, attempts = 0, next_at = now(), failing_since = NULL, problem = ''
     WHERE order_id = $1`,
    [id, version, simulated],
  );
}

async function fail(store: Store, { order_id: id, version, late }: Due, problem: string) {
  await store.database.transaction(async (queries) => {
    // Not when it changed meanwhile, which already started it again.
    const { rows } = await queries.query<{ stopped: boolean }>(
      `UPDATE order_sends SET problem = $3, stopped_at = CASE WHEN $4 THEN now() END WHERE order_id = $1 AND version = $2
       RETURNING stopped_at IS NOT NULL AS stopped`,
      [id, version, problem, late],
    );
    if (!rows[0]?.stopped) return;
    const { company } = await readSettings(queries);
    if (!company.email) return;
    const title = "O CRM não recebe os pedidos há 3 dias";
    const day = new Date().toISOString().slice(0, 10);
    await queueEmail(
      queries,
      // One a day, however many orders stop.
      `integration-stopped-${day}`,
      company.email,
      store.test,
      compose(`${store.test ? "[Teste] " : ""}${title}`, [
        { title },
        { text: `A loja parou de tentar enviar. O último motivo foi: ${problem}. Os pedidos continuam certos aqui, só não chegaram lá.` },
        { text: "Quando estiver resolvido, abra a página Integração do painel e use “Tentar de novo”." },
        { link: "Abrir a integração", url: `${store.siteUrl}/admin/integracao` },
      ]),
    );
  });
}

interface Answer {
  accepted: boolean;
  /** What to show to the team, never what the other side wrote. */
  problem: string;
  /** Nothing else is worth trying now. */
  stop: boolean;
}

/** Sends one message, signed. */
export async function post({ url, key }: NonNullable<Integration["send"]>, id: string, message: object): Promise<Answer> {
  const body = JSON.stringify(message);
  const timestamp = String(Math.floor(Date.now() / 1000));
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": sign(key, id, timestamp, body),
      },
      body,
      // Another address would get the customers' data.
      redirect: "manual",
      signal: AbortSignal.timeout(answerTime),
    });
    await response.body?.cancel();
  } catch {
    return { accepted: false, problem: "sem resposta", stop: true };
  }
  const { status, ok } = response;
  return { accepted: ok, problem: ok ? "" : `resposta ${status || "de redirecionamento"}`, stop: status === 429 || status >= 500 };
}

/** Starts again what stopped or waits, because a person asked. */
export async function retryOrders({ database }: Store) {
  await database.query(
    `UPDATE order_sends SET attempts = 0, next_at = now(), failing_since = NULL, stopped_at = NULL
     WHERE accepted IS NULL OR accepted < version OR simulated`,
  );
}
