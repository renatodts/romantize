import { createHash } from "node:crypto";
import { announce } from "./announce.ts";
import { logged, ServiceError } from "./outside.ts";
import { type Charged, checkPayment, endPayment, isLost, recordAnswer } from "./payments.ts";
import { isUuid } from "./sale.ts";
import { receivedSaleOf } from "./sales.ts";
import type { Store } from "./store.ts";

/** Keeps a notice, and then asks the gateway about the payment it names. */
export async function receiveNotice(store: Store, gatewayId: string, requestId: string) {
  const provider = "mercado-pago";
  const key = createHash("sha256").update(JSON.stringify([provider, gatewayId, requestId])).digest("hex");
  await store.database.query(
    "INSERT INTO webhook_events (key, provider, gateway_id) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING",
    [key, provider, gatewayId],
  );
  await applyNotice(store, { key, provider, gateway_id: gatewayId }).catch(logged);
}

async function applyNotice(store: Store, event: { key: string; provider: string; gateway_id: string }) {
  const { rows } = await store.database.query<{ id: string }>(
    "SELECT id FROM payments WHERE provider = $1 AND gateway_id = $2",
    [event.provider, event.gateway_id],
  );
  if (rows[0]) await checkPayment(store, rows[0].id);
  else await findCharge(store, event);
  await store.database.query("UPDATE webhook_events SET processed_at = now() WHERE key = $1", [event.key]);
}

/** A charge whose answer was lost: its notice is the first to say which one it is. */
async function findCharge(store: Store, event: { provider: string; gateway_id: string }) {
  const gateway = await store.gateway();
  if (gateway.name !== event.provider) throw new ServiceError(event.provider, 0, "no_credential");
  const answer = await gateway.read(event.gateway_id).catch((error: unknown) => {
    if (error instanceof ServiceError && error.status === 404) return null;
    throw error;
  });
  if (!answer || !isUuid(answer.reference)) return;
  const { rows } = await store.database.query<Charged>(
    `SELECT payments.id, payments.order_id, payments.method, orders.total_cents
     FROM payments JOIN orders ON orders.id = payments.order_id
     WHERE payments.id = $1 AND payments.provider = $2 AND payments.method = 'card'`,
    [answer.reference, event.provider],
  );
  if (rows[0]) await recordAnswer(store, rows[0], answer);
}

/** What must happen without anyone asking: payments nobody told about, and orders whose time is over. */
export async function tendOrders(store: Store) {
  const { database } = store;
  const events = await database.query<{ key: string; provider: string; gateway_id: string }>(
    `SELECT key, provider, gateway_id FROM webhook_events
     WHERE processed_at IS NULL AND received_at > now() - interval '1 day' ORDER BY received_at LIMIT 50`,
  );
  for (const event of events.rows) await applyNotice(store, event).catch(logged);

  // Those of orders that were given up too: the gateway may have been silent about a payment that was made.
  const open = await database.query<{ id: string }>(
    `SELECT payments.id FROM payments JOIN orders ON orders.id = payments.order_id
     WHERE payments.checked_at <= now() -
       CASE WHEN orders.status = 'awaiting_payment' AND payments.status <> 'closed'
         THEN interval '1 minute' ELSE interval '1 hour' END
       AND ((payments.status = 'open' AND payments.created_at > now() - interval '30 days')
         OR (${isLost} AND payments.created_at > now() - interval '1 day'))
     ORDER BY payments.checked_at LIMIT 50`,
  );
  for (const { id } of open.rows) await checkPayment(store, id, 60).catch(logged);

  // Nobody could say in a day whether these were charged. A notice can still find them.
  await database.query(
    `UPDATE payments SET status = 'closed'
     WHERE status = 'creating' AND ${isLost} AND created_at <= now() - interval '1 day'`,
  );

  const over = await database.query<{ id: string; payment: string | null; given_up: boolean }>(
    `SELECT orders.id, payments.id AS payment, orders.expires_at < now() - interval '1 day' AS given_up
     FROM orders LEFT JOIN payments ON payments.order_id = orders.id
       AND (payments.status = 'open' OR (payments.status = 'creating' AND ${isLost}))
     WHERE orders.status = 'awaiting_payment' AND orders.expires_at <= now() ORDER BY orders.expires_at LIMIT 50`,
  );
  for (const { id, payment, given_up: givenUp } of over.rows) {
    const ended = !payment || (await endPayment(store, payment).catch(logged)) === "closed";
    if (!ended && !givenUp) continue;
    await database.transaction(async (queries) => {
      const saleLink = await receivedSaleOf(store, queries, id);
      // Only an order still waiting: the payment may have arrived just now.
      const { rows } = await queries.query(
        `UPDATE orders SET status = CASE WHEN $2 THEN 'canceled' ELSE 'expired' END, canceled_at = CASE WHEN $2 THEN now() END
         WHERE id = $1 AND status = 'awaiting_payment' AND expires_at <= now() RETURNING id`,
        [id, saleLink !== undefined],
      );
      // Its customer paid without the site, so no time ran out.
      if (rows[0] && saleLink) await (await announce(store, queries, id)).canceled("received", saleLink);
    });
  }
}

