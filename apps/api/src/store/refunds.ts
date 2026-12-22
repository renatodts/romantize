import { announce } from "./announce.ts";
import { logged } from "./outside.ts";
import { checkPayment, gatewayOf } from "./payments.ts";
import type { Store } from "./store.ts";

interface Waiting {
  payment_id: string;
  order_id: string;
  provider: string;
  gateway_id: string;
  cents: number;
  late: boolean;
}

/**
 * Asks the gateway for the refunds whose time has come, or for the one of a payment. Only the gateway's own
 * answer ends one, so a request without an answer is simply made again: 1, 2, 4... minutes later, up to an hour.
 */
export async function returnMoney(store: Store, paymentId: string | null = null) {
  const { rows } = await store.database.query<Waiting>(
    `UPDATE refunds SET attempts = attempts + 1,
       next_at = now() + least(60, power(2, least(attempts, 6))) * interval '1 minute'
     FROM payments JOIN orders ON orders.id = payments.order_id
     WHERE payments.id = refunds.payment_id AND refunds.id IN (
       SELECT id FROM refunds WHERE status = 'waiting' AND next_at <= now() AND ($1::uuid IS NULL OR payment_id = $1)
       ORDER BY next_at LIMIT 20 FOR UPDATE SKIP LOCKED)
     RETURNING refunds.payment_id, payments.order_id, payments.provider, payments.gateway_id,
       COALESCE(payments.charged_cents, orders.total_cents) AS cents,
       refunds.warned_at IS NULL AND refunds.created_at < now() - interval '1 day' AS late`,
    [paymentId],
  );
  for (const refund of rows) {
    const done = await tryRefund(store, refund).catch(logged);
    if (!done && refund.late) await warnTeam(store, refund);
  }
}

async function tryRefund(store: Store, { payment_id: id, provider, gateway_id: gatewayId }: Waiting) {
  // An earlier request may have worked without an answer.
  if ((await checkPayment(store, id)) === "paid") {
    await (await gatewayOf(store, provider)).refund(gatewayId).catch(logged);
    await checkPayment(store, id);
  }
  const { rows } = await store.database.query<{ status: string }>("SELECT status FROM refunds WHERE payment_id = $1", [id]);
  return rows[0]?.status === "done";
}

async function warnTeam(store: Store, { payment_id: id, order_id: orderId, cents }: Waiting) {
  console.error(`the refund of payment ${id} is not done after a day`);
  await store.database.transaction(async (queries) => {
    await queries.query("UPDATE refunds SET warned_at = now() WHERE payment_id = $1", [id]);
    await (await announce(store, queries, orderId)).lateRefund(id, cents);
  });
}
