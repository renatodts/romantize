import type { Author } from "../admin/log.ts";
import { announce } from "./announce.ts";
import { returnedNothing } from "./gateways.ts";
import { paidBy } from "./orders.ts";
import { logged } from "./outside.ts";
import { checkPayment, endPart, gatewayOf } from "./payments.ts";
import { lockOrder, logOrder, orderNumber } from "./progress.ts";
import { Refusal, unavailable } from "./refusal.ts";
import type { Store } from "./store.ts";

interface Waiting {
  payment_id: string;
  order_id: string;
  provider: string;
  gateway_id: string;
  /** Null for all of it. */
  part: number | null;
  cents: number;
  late: boolean;
}

/**
 * Asks the gateway for the refunds whose time has come, or for the one of a payment. Only the gateway's own
 * answer, or a person who did it there, ends one. A request without an answer is made again: 1, 2, 4... minutes
 * later, up to an hour.
 */
export async function returnMoney(store: Store, paymentId: string | null = null) {
  const { rows } = await store.database.query<Waiting>(
    `UPDATE refunds SET attempts = attempts + 1,
       next_at = now() + least(60, power(2, least(attempts, 6))) * interval '1 minute'
     FROM payments JOIN orders ON orders.id = payments.order_id
     WHERE payments.id = refunds.payment_id AND refunds.id IN (
       SELECT refunds.id FROM refunds JOIN payments ON payments.id = refunds.payment_id
       WHERE refunds.status = 'waiting' AND payments.provider <> 'outside' AND next_at <= now()
         AND ($1::uuid IS NULL OR payment_id = $1)
       ORDER BY next_at LIMIT 20 FOR UPDATE OF refunds SKIP LOCKED)
     RETURNING refunds.payment_id, payments.order_id, payments.provider, payments.gateway_id, refunds.cents AS part,
       COALESCE(refunds.cents, payments.charged_cents, orders.total_cents) AS cents,
       refunds.warned_at IS NULL AND refunds.created_at < now() - interval '1 day' AS late`,
    [paymentId],
  );
  for (const refund of rows) {
    const done = await tryRefund(store, refund).catch(logged);
    if (!done && refund.late) await warnTeam(store, refund);
  }
}

/** Answers whether nobody has to be told: it is done, or a person was already asked for it. */
async function tryRefund(store: Store, refund: Waiting) {
  const { payment_id: id, part } = refund;
  // An earlier request may have worked without an answer.
  const state = await checkPayment(store, id);
  if (state === "paid" || (state === "partial" && part === null)) {
    if (await askGateway(store, refund)) await checkPayment(store, id);
    else await handOver(store, refund);
  } else if (state === "partial") {
    // Not by a request from here, so how much went back is not known.
    await handOver(store, refund);
  }
  const { rows } = await store.database.query<{ over: boolean }>(
    "SELECT status = 'done' OR by_hand AS over FROM refunds WHERE payment_id = $1",
    [id],
  );
  return rows[0]?.over ?? true;
}

/**
 * Asks once. A part can be returned twice, so while an earlier request may have worked it is asked for only with
 * the same key, and for no more than a day, because how long the gateway remembers a key is not known. Answers
 * whether it could still ask.
 */
async function askGateway(store: Store, { payment_id: id, provider, gateway_id: gatewayId, part }: Waiting) {
  const gateway = await gatewayOf(store, provider);
  const { rows } = await store.database.query<{ key: string; first: boolean }>(
    `UPDATE refunds SET asked_at = COALESCE(refunds.asked_at, now()) FROM refunds AS before
     WHERE refunds.payment_id = $1 AND before.id = refunds.id AND refunds.status = 'waiting' AND NOT refunds.by_hand
       AND (refunds.cents IS NULL OR refunds.asked_at IS NULL OR refunds.asked_at > now() - interval '1 day')
     RETURNING refunds.request_key AS key, before.asked_at IS NULL AS first`,
    [id],
  );
  const request = rows[0];
  if (!request) return false;
  try {
    await gateway.refund(gatewayId, { cents: part, key: request.key });
  } catch (error) {
    logged(error);
    // A refusal says nothing about the requests before it.
    if (returnedNothing(error) && (request.first || part === null)) {
      await store.database.query(
        `UPDATE refunds SET asked_at = NULL, request_key = gen_random_uuid()
         WHERE payment_id = $1 AND request_key = $2 AND status = 'waiting'`,
        [id, request.key],
      );
    }
  }
  return true;
}

/** Leaves the refund of a part to the team, and tells them once. It is still read, in case it shows up. */
async function handOver(store: Store, { payment_id: id, order_id: orderId, cents }: Waiting) {
  await store.database.transaction(async (queries) => {
    const { rows } = await queries.query(
      `UPDATE refunds SET by_hand = true
       WHERE payment_id = $1 AND status = 'waiting' AND cents IS NOT NULL AND NOT by_hand RETURNING id`,
      [id],
    );
    if (rows[0]) await (await announce(store, queries, orderId)).refundByHand(id, cents);
  });
}

/** Someone of the team returned the money, at the gateway or without it, and says so. */
export async function confirmReturned(store: Store, author: Author, number: string) {
  const find = `SELECT payments.id, payments.order_id, payments.provider FROM orders JOIN payments ON payments.id = ${paidBy}
    JOIN refunds ON refunds.payment_id = payments.id
    WHERE orders.number = $1 AND orders.status = 'canceled' AND refunds.status = 'waiting' AND refunds.by_hand`;
  const { rows } = await store.database.query<{ id: string; order_id: string; provider: string }>(find, [orderNumber(number)]);
  const payment = rows[0];
  if (!payment) throw new Refusal("not_now");
  // Of money that was received outside, only a person knows.
  if (payment.provider !== "outside") {
    const state = await checkPayment(store, payment.id).catch(unavailable);
    if (state === "refunded") return;
    if (state !== "partial") throw new Refusal("not_returned");
  }
  await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "id", payment.order_id);
    const cents = await endPart(store, queries, payment, "by_hand");
    if (cents) await logOrder(queries, author, order.number, { field: "refunded", from: null, to: cents });
  });
}

async function warnTeam(store: Store, { payment_id: id, order_id: orderId, cents }: Waiting) {
  console.error(`the refund of payment ${id} is not done after a day`);
  await store.database.transaction(async (queries) => {
    await queries.query("UPDATE refunds SET warned_at = now() WHERE payment_id = $1", [id]);
    await (await announce(store, queries, orderId)).lateRefund(id, cents);
  });
}
