import type { Queries } from "../database.ts";
import { announce } from "./announce.ts";
import { type Label, type Labels, wasRefused } from "./carrier-labels.ts";
import { logged, ServiceError } from "./outside.ts";
import { lockOrder, recordDelivered, recordSent } from "./progress.ts";
import type { Store } from "./store.ts";

/** A label to be asked about. */
interface Asked {
  id: string;
  order_id: string;
  provider: Labels["name"];
  carrier_id: string;
  canceling: boolean;
}

/** Who sold a label. After Melhor Envio is turned on, the simulated ones still answer for themselves. */
export function labelsOf(store: Store, provider: string): Labels {
  const labels = [store.labels, store.simulatedLabels].find(({ name }) => name === provider);
  if (!labels) throw new ServiceError("Melhor Envio", 0, "no_credential");
  return labels;
}

/**
 * Asks where the parcels are: the simulated ones always, and the others every 30 minutes, or at once after a
 * notice. Finishes a label that was paid, and cancels the ones that should not be used. It never pays.
 */
export async function followParcels(store: Store) {
  // One left before it had a label, and that nobody went on with. Melhor Envio's cart lasts 7 days.
  await store.database.query(
    `UPDATE shipments SET status = 'canceled'
     WHERE status = 'buying' AND carrier_id IS NULL AND NOT by_hand AND created_at < now() - interval '8 days'`,
  );
  const { rows } = await store.database.query<Asked>(
    `UPDATE shipments SET checked_at = now() WHERE id IN (
       SELECT id FROM shipments
       WHERE provider <> 'manual' AND carrier_id IS NOT NULL
         AND (cancel_asked_at IS NOT NULL OR (NOT by_hand AND status IN ('buying', 'ready', 'posted', 'undelivered')))
         AND (provider = 'simulated' OR checked_at IS NULL OR checked_at < now() - interval '30 minutes')
       ORDER BY checked_at NULLS FIRST LIMIT 50 FOR UPDATE SKIP LOCKED)
     RETURNING id, order_id, provider, carrier_id, cancel_asked_at IS NOT NULL AS canceling`,
  );
  for (const provider of new Set(rows.map((row) => row.provider))) {
    const asked = rows.filter((row) => row.provider === provider);
    try {
      const labels = labelsOf(store, provider);
      const found = await labels.read(asked.map(({ carrier_id }) => carrier_id));
      for (const parcel of asked) {
        const label = found.get(parcel.carrier_id);
        if (label) await follow(store, labels, parcel, label).catch(logged);
      }
    } catch (error) {
      logged(error);
    }
  }
}

async function follow(store: Store, labels: Labels, parcel: Asked, label: Label) {
  if (parcel.canceling) return callOff(store, labels, parcel, label);
  if (label.state === "paid") {
    await labels.generate(parcel.carrier_id);
    return recordLabel(store, parcel, await readOne(labels, parcel.carrier_id));
  }
  return recordLabel(store, parcel, label);
}

export async function readOne(labels: Labels, carrierId: string): Promise<Label> {
  return (await labels.read([carrierId])).get(carrierId) ?? { state: "gone", tracking: "", problem: "" };
}

/** Cancels a label at the carrier. One that was posted meanwhile travels, and is recorded as that. */
async function callOff(store: Store, labels: Labels, parcel: Asked, label: Label) {
  let now = label;
  if (label.state === "gone") {
    // Missing from one answer is not enough. The cancellation itself has to work, or to be refused.
    await labels.cancel(parcel.carrier_id).catch((error: unknown) => {
      if (!wasRefused(error)) throw error;
    });
    now = { ...label, state: "canceled" };
  } else if (label.state === "cart") {
    await labels.remove(parcel.carrier_id);
    now = { ...label, state: "canceled" };
  } else if (label.state === "paid" || label.state === "ready") {
    // A refusal may mean that it was posted at this moment, so what counts is the next answer.
    await labels.cancel(parcel.carrier_id).catch(logged);
    now = await readOne(labels, parcel.carrier_id);
  }
  await recordLabel(store, parcel, now);
}

/** Tries now to cancel a label whose cancellation was asked for. The job goes on with it. */
export async function callOffNow(store: Store, parcelId: string) {
  const { rows } = await store.database.query<Asked>(
    `SELECT id, order_id, provider, carrier_id, true AS canceling FROM shipments
     WHERE id = $1 AND cancel_asked_at IS NOT NULL AND carrier_id IS NOT NULL`,
    [parcelId],
  );
  const parcel = rows[0];
  if (!parcel) return;
  const labels = labelsOf(store, parcel.provider);
  await callOff(store, labels, parcel, await readOne(labels, parcel.carrier_id));
}

/**
 * Asks for the label of an order to be canceled, in the transaction that locked the order. It goes on being
 * the order's parcel until the carrier confirms. Answers with the parcel, if there was one to cancel.
 */
export async function dropLabel(queries: Queries, orderId: string): Promise<string | null> {
  const { rows } = await queries.query<{ id: string }>(
    `UPDATE shipments SET cancel_asked_at = COALESCE(cancel_asked_at, now()), checked_at = NULL,
       status = CASE WHEN carrier_id IS NULL THEN 'canceled' ELSE status END
     WHERE order_id = $1 AND provider <> 'manual' AND NOT by_hand AND status IN ('buying', 'ready')
     RETURNING id`,
    [orderId],
  );
  return rows[0]?.id ?? null;
}

interface ParcelRow {
  status: string;
  tracking: string;
  by_hand: boolean;
  old: boolean;
  pay_asked: boolean;
  /** Asked to be paid long enough ago for a label still in the cart to be surely unpaid. */
  unpaid: boolean;
}

/** Writes what the carrier says of a parcel, moves its order along, and tells who has to know. */
export async function recordLabel(store: Store, { id, order_id: orderId }: Pick<Asked, "id" | "order_id">, label: Label) {
  await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "id", orderId);
    const { rows } = await queries.query<ParcelRow>(
      `SELECT status, tracking, by_hand, created_at < now() - interval '7 days' AS old, pay_asked_at IS NOT NULL AS pay_asked,
         COALESCE(pay_asked_at < now() - interval '1 hour', false) AS unpaid FROM shipments WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const parcel = rows[0];
    if (!parcel || ["canceled", "returned", "delivered"].includes(parcel.status)) return;
    const write = (changes: Record<string, unknown>) => {
      const names = Object.keys(changes);
      return queries.query(`UPDATE shipments SET ${names.map((name, i) => `${name} = $${i + 2}`).join(", ")} WHERE id = $1`, [
        id,
        ...Object.values(changes),
      ]);
    };
    const { state, tracking, problem } = label;
    if (parcel.by_hand) {
      // Someone sent it another way. All that is left to know is whether its unused label was canceled.
      if (!["cart", "paid", "ready", "gone", "unknown"].includes(state)) await write({ cancel_asked_at: null });
      return;
    }
    const waits = parcel.status === "buying" || parcel.status === "ready";

    if (state === "canceled") {
      if (waits) await write({ status: "canceled", cancel_asked_at: null });
      // Someone said that it was sent, so it went without this label.
      else await write({ by_hand: true, cancel_asked_at: null });
      return;
    }
    if (state === "gone") {
      // The cart keeps a label for 7 days. One that may have been paid ends only when the carrier says so.
      if (waits && parcel.old && !parcel.pay_asked) await write({ status: "canceled", cancel_asked_at: null });
      return;
    }
    if (state === "cart" && parcel.unpaid) await write({ pay_asked_at: null });
    if (state === "ready") {
      if (waits) await write({ status: "ready", tracking: tracking || parcel.tracking, problem });
      else await write({ problem });
      return;
    }
    if (state !== "posted" && state !== "delivered" && state !== "undelivered") return;

    const code = tracking || parcel.tracking;
    const moved = { tracking: code, problem, cancel_asked_at: null };
    if (order.status !== "paid") {
      // It travels, and its order was canceled. Someone has to see to it until it is back.
      const arrived = state === "delivered" ? "A transportadora entregou este pacote ao cliente." : problem;
      await write({ ...moved, status: "posted", problem: arrived, by_hand: state === "delivered" });
      if (waits) await (await announce(store, queries, orderId)).parcelOut(id);
      return;
    }
    if (state === "posted") {
      if (parcel.status === "undelivered") return;
      await write({ ...moved, status: "posted" });
      if (waits || code !== parcel.tracking) {
        await recordSent(queries, orderId);
        await (await announce(store, queries, orderId)).sent(id);
      }
      return;
    }
    if (state === "undelivered") {
      if (parcel.status === "undelivered") return;
      await write({ ...moved, status: "undelivered" });
      await recordSent(queries, orderId);
      await queries.query("UPDATE orders SET undelivered_at = now() WHERE id = $1", [orderId]);
      await (await announce(store, queries, orderId)).undelivered(id);
      return;
    }
    await write({ ...moved, status: "delivered" });
    await recordSent(queries, orderId);
    await recordDelivered(store, queries, orderId);
  });
}

/** What Melhor Envio says about a label is asked of it, and never taken from the notice. */
export async function receiveLabelNotice(store: Store, carrierId: string) {
  const { rows } = await store.database.query(
    "UPDATE shipments SET checked_at = NULL WHERE provider = 'melhor-envio' AND carrier_id = $1 RETURNING id",
    [carrierId],
  );
  if (rows[0]) await followParcels(store);
}
