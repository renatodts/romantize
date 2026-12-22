import type { LabelForm, LabelOffer } from "@romantize/core";
import { Fields, parseInvoiceKey, wholeNumber } from "../admin/fields.ts";
import type { Author } from "../admin/log.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { type LabelQuote, type LabelRequest, type Labels, refusalText, wasRefused } from "./carrier-labels.ts";
import type { PackedItem } from "./carriers.ts";
import { gaveUp } from "./orders.ts";
import { logged } from "./outside.ts";
import { callOffNow, dropLabel, labelsOf, readOne, recordLabel } from "./parcels.ts";
import { liveParcel, lockOrder, logOrder, orderNumber, type Parcel, refuseAsked, type Standing } from "./progress.ts";
import { Refusal, unavailable } from "./refusal.ts";
import type { Store } from "./store.ts";

interface Sending {
  quote: LabelQuote;
  paidCents: number;
  service: string;
  request: Omit<LabelRequest, "volume" | "invoiceKey" | "offeredCents">;
}

const canBuy = ({ stage, pickup }: Standing) => !pickup && (stage === "paid" || stage === "preparing");

type SentItem = PackedItem & { name: string; packed: boolean };

/** What an order needs to go by the service that its customer chose, at today's price. */
async function prepare(store: Store, order: Standing, labels: Labels): Promise<Sending> {
  // A real label is not spent on a test, and someone who paid for the sending gets no simulated one.
  if (order.test !== store.test || (!order.test && labels.name === "simulated")) throw new Refusal("no_label");
  const { company, shipping } = await readSettings(store.database);
  // The label shows the company's address, and the carrier charges from it.
  if (company.cep !== shipping.originCep) throw new Refusal("other_origin");
  const { rows } = await store.database.query<LabelRequest["to"] & { serviceId: string; service: string; paidCents: number }>(
    `SELECT name, email, whatsapp, cpf, cep, street, street_number AS number, complement, district, city, state,
       shipping_service AS "serviceId", shipping_name AS service, shipping_cents AS "paidCents"
     FROM orders WHERE id = $1`,
    [order.id],
  );
  const items = await store.database.query<SentItem>(
    `SELECT size_id AS "sizeId", product_name || ', ' || size_label AS name, order_items.price_cents AS "priceCents",
       quantity, weight_g AS "weightG", length_cm AS "lengthCm", width_cm AS "widthCm", height_cm AS "heightCm",
       (weight_g IS NOT NULL AND length_cm IS NOT NULL AND width_cm IS NOT NULL AND height_cm IS NOT NULL) AS packed
     FROM order_items JOIN product_sizes ON product_sizes.id = size_id WHERE order_id = $1 ORDER BY name`,
    [order.id],
  );
  const found = rows[0];
  if (!found || items.rows.length === 0 || items.rows.some(({ packed }) => !packed)) throw new Refusal("no_label");
  const { serviceId, service, paidCents, ...to } = found;
  const parcel = { items: items.rows, fromCep: company.cep.replace("-", ""), toCep: to.cep, contact: company.email };
  const quote = await labels.quote(parcel, serviceId).catch(unavailable);
  if (!quote) throw new Refusal("no_label");
  const request = { reference: String(order.number), serviceId, from: company, to, items: items.rows };
  return { quote, paidCents, service, request };
}

/** The label for an order, before anyone buys it. */
export async function offerLabel(store: Store, number: string): Promise<LabelOffer> {
  const order = await store.database.transaction((queries) => lockOrder(queries, "number", orderNumber(number)));
  if (!canBuy(order)) throw new Refusal("not_now");
  const { quote, paidCents, service } = await prepare(store, order, store.labels);
  return { service, priceCents: quote.priceCents, paidCents };
}

/**
 * Buys the label of an order, one saved step at a time, so that asking again goes on from where it stopped.
 * Only a person asking comes here, with the price that was on the page.
 */
export async function buyLabel(store: Store, author: Author, number: string, body: Record<string, unknown>) {
  const order = await store.database.transaction((queries) => lockOrder(queries, "number", orderNumber(number)));
  if (!canBuy(order)) throw new Refusal("not_now");
  refuseAsked(order);
  const fields = new Fields();
  const agreed = fields.parsed("priceCents", String(body.priceCents ?? ""), wholeNumber(1, 10_000_000));
  if (!agreed) fields.refuse("priceCents", "required");
  const typed: Partial<LabelForm> = body;
  const invoiceKey = order.invoice_issued ? fields.parsed("invoiceKey", typed.invoiceKey, parseInvoiceKey) : "";
  if (invoiceKey === null) fields.refuse("invoiceKey", "required");
  if (!fields.valid || !agreed) throw new Refusal("invalid", fields.problems);

  // Also when one was begun before the store changed its kind.
  if (order.test !== store.test) throw new Refusal("no_label");
  const before = await store.database.transaction((queries) => liveParcel(queries, order.id));
  // Another can be bought once the carrier confirms that this one is no longer good.
  if (before?.canceling) throw new Refusal("not_now");
  if (before?.status === "ready") return;
  const labels = before && before.provider !== "manual" ? labelsOf(store, before.provider) : store.labels;
  let [parcelId, carrierId] = [before?.id, before && (await usableLabel(store, labels, before, agreed, invoiceKey ?? ""))];
  if (!carrierId) {
    const sending = await prepare(store, order, labels);
    if (sending.quote.priceCents > agreed) throw new Refusal("price_changed");
    parcelId = await store.database.transaction((queries) =>
      startBuying(queries, author, order, { labels, service: sending.service, agreed, invoiceKey: invoiceKey ?? "" }),
    );
    const request = { ...sending.request, volume: sending.quote.volume, invoiceKey: invoiceKey ?? "", offeredCents: sending.quote.priceCents };
    carrierId = await addLabel(store, labels, parcelId, request, agreed);
  }
  if (parcelId && carrierId) await payLabel(store, labels, { id: parcelId, order_id: order.id, carrier_id: carrierId });
}

/**
 * The label that was made before, to go on with, or null when a new one has to be made: the one in the cart
 * costs more than what was agreed to now, goes with another invoice, or left the cart unpaid.
 */
async function usableLabel(store: Store, labels: Labels, parcel: Parcel, agreed: number, invoiceKey: string) {
  if (!parcel.carrier_id) return null;
  const { state } = await readOne(labels, parcel.carrier_id).catch(unavailable);
  const isSame = (parcel.price_cents ?? 0) <= agreed && parcel.invoice_key === invoiceKey;
  if (state === "gone" ? parcel.pay_asked : state !== "cart" || isSame) return parcel.carrier_id;
  if (state === "cart") await labels.remove(parcel.carrier_id).catch(unavailable);
  const { rows } = await store.database.query(
    "UPDATE shipments SET carrier_id = NULL, pay_asked_at = NULL WHERE id = $1 AND carrier_id = $2 AND status = 'buying' RETURNING id",
    [parcel.id, parcel.carrier_id],
  );
  if (!rows[0]) throw new Refusal("not_now");
  return null;
}

interface Start {
  labels: Labels;
  service: string;
  agreed: number;
  invoiceKey: string;
}

/** Records the parcel before anything is asked outside. Two people at once get the same one. */
async function startBuying(queries: Queries, author: Author, { id, number }: Standing, start: Start) {
  const order = await lockOrder(queries, "id", id);
  if (!canBuy(order)) throw new Refusal("not_now");
  refuseAsked(order);
  const live = await liveParcel(queries, id);
  if (live) {
    if (live.status === "buying" && !live.carrier_id) {
      await queries.query("UPDATE shipments SET price_cents = $2, invoice_key = $3, problem = '' WHERE id = $1", [
        live.id,
        start.agreed,
        start.invoiceKey,
      ]);
    }
    return live.id;
  }
  const { rows } = await queries.query<{ id: string }>(
    `INSERT INTO shipments (order_id, provider, status, service, price_cents, invoice_key)
     VALUES ($1, $2, 'buying', $3, $4, $5) RETURNING id`,
    [id, start.labels.name, start.service, start.agreed, start.invoiceKey],
  );
  await logOrder(queries, author, number, { field: "label", from: null, to: start.agreed });
  return rows[0]?.id ?? "";
}

/** Makes the label, still unpaid, and saves its id. Of two made at once, one stays. */
async function addLabel(store: Store, labels: Labels, parcelId: string, request: LabelRequest, agreed: number) {
  const { id, priceCents } = await labels.add(request).catch((error) => refused(store, parcelId, error));
  if (priceCents > agreed) {
    await labels.remove(id).catch(logged);
    await store.database.query("UPDATE shipments SET status = 'canceled' WHERE id = $1 AND carrier_id IS NULL", [parcelId]);
    throw new Refusal("price_changed");
  }
  const { rows } = await store.database.query(
    `UPDATE shipments SET carrier_id = $2, price_cents = $3 WHERE id = $1 AND carrier_id IS NULL AND status = 'buying'
       AND cancel_asked_at IS NULL AND NOT by_hand RETURNING id`,
    [parcelId, id, priceCents],
  );
  if (rows[0]) return id;
  // Someone else's label came first, or the order was canceled meanwhile.
  await labels.remove(id).catch(logged);
  const { rows: other } = await store.database.query<{ carrier_id: string }>(
    "SELECT carrier_id FROM shipments WHERE id = $1 AND status IN ('buying', 'ready') AND cancel_asked_at IS NULL AND NOT by_hand",
    [parcelId],
  );
  if (!other[0]?.carrier_id) throw new Refusal("not_now");
  return other[0].carrier_id;
}

async function payLabel(store: Store, labels: Labels, parcel: { id: string; order_id: string; carrier_id: string }) {
  let label = await readOne(labels, parcel.carrier_id).catch(unavailable);
  if (label.state === "cart") {
    const { rows } = await store.database.query(
      `UPDATE shipments SET pay_asked_at = now() WHERE id = $1 AND carrier_id = $2 AND status = 'buying'
         AND cancel_asked_at IS NULL AND NOT by_hand
         AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.id = shipments.order_id AND ${gaveUp}) RETURNING id`,
      [parcel.id, parcel.carrier_id],
    );
    if (!rows[0]) throw new Refusal("not_now");
    const failure = await labels.pay(parcel.carrier_id).then(
      () => null,
      (error: unknown) => error,
    );
    // It refuses to be paid twice, and an answer can be lost after the payment. What counts is how it is now.
    label = await readOne(labels, parcel.carrier_id).catch(unavailable);
    if (label.state === "cart") {
      if (wasRefused(failure)) await store.database.query("UPDATE shipments SET pay_asked_at = NULL WHERE id = $1", [parcel.id]);
      await refused(store, parcel.id, failure);
    }
  }
  if (label.state === "paid") {
    await labels.generate(parcel.carrier_id).catch(logged);
    label = await readOne(labels, parcel.carrier_id).catch(unavailable);
  }
  await recordLabel(store, parcel, label);
  if (["cart", "paid", "gone", "unknown"].includes(label.state)) throw new Refusal("unavailable");
}

/** Keeps what the service said for the team to read, when it said no. */
async function refused(store: Store, parcelId: string, error: unknown): Promise<never> {
  if (!wasRefused(error)) return error ? unavailable(error) : Promise.reject(new Refusal("unavailable"));
  logged(error);
  await store.database.query("UPDATE shipments SET problem = $2 WHERE id = $1", [
    parcelId,
    refusalText(error) || "O Melhor Envio recusou, sem dizer por quê.",
  ]);
  throw new Refusal("label_refused");
}

export async function labelFile(store: Store, number: string): Promise<{ url: string | null }> {
  const parcel = await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "number", orderNumber(number));
    return liveParcel(queries, order.id);
  });
  if (parcel?.status !== "ready" || !parcel.carrier_id) throw new Refusal("not_now");
  const { carrier_id: id, provider } = parcel;
  return { url: await Promise.resolve().then(() => labelsOf(store, provider).file(id)).catch(unavailable) };
}

export async function cancelLabel(store: Store, author: Author, number: string) {
  const parcelId = await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "number", orderNumber(number));
    const parcel = await liveParcel(queries, order.id);
    const dropped = await dropLabel(queries, order.id);
    if (!dropped) throw new Refusal("not_now");
    if (!parcel?.canceling) await logOrder(queries, author, order.number, { field: "label", from: true, to: null });
    return dropped;
  });
  // The job goes on with it if the carrier does not answer now.
  await callOffNow(store, parcelId).catch(logged);
}
