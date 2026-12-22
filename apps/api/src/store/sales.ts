import { randomBytes } from "node:crypto";
import {
  type AgreedItem,
  type AgreedSale,
  type FieldProblem,
  mostDiscount,
  type OrderAccess,
  type SaleAnswer,
  type SaleProblem,
  type SaleState,
} from "@romantize/core";
import { type Author, writeLog } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { type Buyer, hintOf, isReplaced } from "./buyers.ts";
import { cancelWaiting } from "./cancel.ts";
import { sameKey } from "./orders.ts";
import { logged } from "./outside.ts";
import { lockOrder, logOrder, orderNumber } from "./progress.ts";
import { Refusal } from "./refusal.ts";
import { endLoss, finishAsked, finishLost, forgetAsked, lockAsked, refuseWaiting } from "./request-ends.ts";
import { warnOfSale } from "./sale-emails.ts";
import { isSelling, isUuid, readItem } from "./sale.ts";
import type { Store } from "./store.ts";

/** What superbaileys says of a sale that was won. The prices are not in it. */
export interface WonSale {
  id: string;
  version: number;
  contact: { id: string; name: string; whatsapp: string; email: string };
  items: { sizeId: string; quantity: number }[];
  discountCents: number;
  shippingCents: number | null;
  /** How much money came without the site, or null when none did. */
  receivedCents: number | null;
  /** The last request of the store that was applied to it there. */
  requestId: string | null;
  /** When somebody last asked for new prices, or null when nobody did. Undefined when the message does not say. */
  renewedAt: Date | null | undefined;
  /** When its link was last sent by WhatsApp. */
  linkSentAt: Date | null;
}

/** A sale that is no longer won. */
export interface LostSale {
  id: string;
  version: number;
  lost: true;
}

/** What was wrong in a message, by the name of its field. */
export class WrongField extends Error {
  readonly field: string;
  constructor(field: string) {
    super("invalid message");
    this.field = field;
  }
}

/** What a `sale.won` settles, with the prices that hold for it. */
interface Terms {
  items: AgreedItem[];
  discountCents: number;
  shippingCents: number | null;
  received: boolean;
  /** Since when the prices hold, in ISO 8601. */
  at: string;
}

/** A version of a sale. The contact is not in it, because that one applies as soon as it comes. */
type Version = { version: number } & ({ lost: true } | ({ lost: false } & Terms));

export interface SaleRow {
  id: string;
  external_id: string;
  version: number;
  access_key: string;
  contact_id: string | null;
  name: string;
  whatsapp: string;
  email: string;
  items: AgreedItem[];
  discount_cents: number;
  shipping_cents: number | null;
  /** By a message, or by the team. */
  received: boolean;
  received_by_team: boolean;
  agreed_at: Date;
  renewed_at: Date | null;
  lost: boolean;
  erased: boolean;
  late: boolean;
  /** What the last version says, when it differs from what was paid, and what of that somebody looked at. */
  late_terms: string | null;
  checked_terms: string | null;
  /** Its prices no longer hold. */
  over: boolean;
  /** The version that waits for a payment to end. */
  next: Version | null;
  /** The terms of the last `sale.won`, when they are not the ones above. */
  latest: Terms | null;
  order_id: string | null;
  /** What the team knows of who buys. Null once an order pays it. */
  buyer: Buyer | null;
  /** Its order is about to be made without a person. */
  completes: boolean;
}

/** For how long the prices of a sale hold, and its link with them. */
export const saleDays = 30;

export const saleColumns = `id, external_id, version::float8 AS version, access_key, contact_id, name, whatsapp, email, items, discount_cents,
  shipping_cents, received OR received_by_team_at IS NOT NULL AS received,
  received_by_team_at IS NOT NULL AS received_by_team, agreed_at, renewed_at, lost_at IS NOT NULL AS lost,
  erased_at IS NOT NULL AS erased, late_at IS NOT NULL AS late, late_terms, checked_terms, agreed_at < now() - interval '${saleDays} days' AS over,
  next, latest, order_id, buyer, complete_at IS NOT NULL AS completes`;

/** SQL: whether the version that waits for a payment says that nobody should pay: it was lost, or its money came. */
export const isOver = "(won_sales.next->>'lost' = 'true' OR won_sales.next->>'received' = 'true')";

/** Refuses a new payment of an order whose sale was lost, or whose money came another way, while a card was in review. */
export async function refuseOver(queries: Queries, orderId: string) {
  const { rows } = await queries.query(
    `SELECT 1 FROM won_sales JOIN orders ON orders.sale_id = won_sales.id WHERE orders.id = $1 AND ${isOver}`,
    [orderId],
  );
  if (rows[0]) throw new Refusal("not_awaiting");
}

/**
 * The link of an order's sale, when its money came without the site, so that the customer is told of that and not
 * that nothing was paid. The last version from superbaileys decides, and without one, whether the team says so.
 */
export async function receivedSaleOf(store: Store, queries: Queries, orderId: string, byTeam = false) {
  const { rows } = await queries.query<Pick<SaleRow, "id" | "access_key" | "next">>(
    "SELECT id, access_key, next FROM won_sales WHERE id = (SELECT sale_id FROM orders WHERE id = $1)",
    [orderId],
  );
  const sale = rows[0];
  if (!sale || sale.next?.lost) return undefined;
  return byTeam || sale.next?.received ? saleLink(store, sale) : undefined;
}

/** A sale, and the order that waits for its payment, or that paid it. */
export interface Sale extends SaleRow {
  order: (OrderAccess & { id: string }) | null;
}

export const saleCents = ({ items }: Pick<SaleRow, "items">) =>
  items.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0);

/**
 * Locks a sale and answers how it is now, or null when there is none. A version that waited for a payment
 * applies here, once that payment ended.
 */
export async function lockSale(
  store: Store,
  queries: Queries,
  column: "id" | "external_id",
  value: string,
): Promise<Sale | null> {
  await queries.query(`SELECT 1 FROM won_sales WHERE ${column} = $1 FOR UPDATE`, [value]);
  const read = async () => {
    const { rows } = await queries.query<SaleRow>(`SELECT ${saleColumns} FROM won_sales WHERE ${column} = $1`, [value]);
    return rows[0];
  };
  let row = await read();
  if (!row) return null;
  const { rows: orders } = await queries.query<OrderAccess & { id: string }>(
    `SELECT id, number, access_key AS key FROM orders
     WHERE id = $2 OR ($2::uuid IS NULL AND sale_id = $1 AND status = 'awaiting_payment')`,
    [row.id, row.order_id],
  );
  const order = orders[0] ?? null;
  if (row.next && (!order || row.order_id)) {
    await settle(store, queries, row, row.next);
    row = await read();
    if (!row) return null;
  }
  return { ...row, order };
}

const inForce = (row: SaleRow): Terms => ({
  items: row.items,
  discountCents: row.discount_cents,
  shippingCents: row.shipping_cents,
  received: row.received,
  at: row.agreed_at.toISOString(),
});

type Due = Pick<Terms, "discountCents" | "shippingCents"> & { items: Pick<AgreedItem, "sizeId" | "quantity">[] };

const dueCents = (terms: Terms) => saleCents(terms) - terms.discountCents + (terms.shippingCents ?? 0);

/** The commercial part of a version, to compare. The order of the items says nothing. */
const commercial = ({ items, discountCents, shippingCents }: Due, receivedCents: number | null) =>
  JSON.stringify([items.map(({ sizeId, quantity }) => `${sizeId}:${quantity}`).sort(), discountCents, shippingCents, receivedCents]);

/** The same for terms that were taken. What the team marked as received stays received, whatever a message says. */
const commercialOf = (terms: Terms, { received_by_team: byTeam }: SaleRow) =>
  commercial(terms, terms.received || byTeam ? dueCents(terms) : null);

/** Changes when what the customer agrees to changes. A new version may bring only another contact. */
export const agreementOf = ({ items, discount_cents: discountCents, shipping_cents: shippingCents, received }: SaleRow) =>
  JSON.stringify([
    items.map(({ sizeId, quantity, priceCents }) => `${sizeId}:${quantity}:${priceCents}`).sort(),
    discountCents,
    shippingCents,
    received,
  ]);

/** Applies a newer version, or only notes whether it differs from what was paid. */
async function settle(store: Store, queries: Queries, row: SaleRow, version: Version) {
  if (row.order_id) {
    const says = version.lost ? "lost" : commercialOf(version, row);
    const late = says !== commercialOf(inForce(row), row);
    // One that somebody looked at asks again only for something else.
    const wasSeen = !row.late || row.late_terms === row.checked_terms;
    await queries.query(
      `UPDATE won_sales SET version = $2, next = NULL, late_at = CASE WHEN $3 THEN COALESCE(late_at, now()) END,
         latest = CASE WHEN $3 THEN COALESCE($4, latest) END, late_terms = CASE WHEN $3 THEN $5 END,
         checked_terms = CASE WHEN $3 THEN checked_terms END, updated_at = now() WHERE id = $1`,
      [row.id, version.version, late, version.lost ? null : JSON.stringify(termsIn(version)), says],
    );
    if (late && wasSeen && says !== row.checked_terms) await warnOfSale(store, queries, row, "changed_after_order");
    return;
  }
  // One that was won and lost during the same payment is lost with what it said last, such as money that came.
  const terms = version.lost ? row.latest : version;
  if (terms) {
    await queries.query(
      `UPDATE won_sales SET items = $2, discount_cents = $3, shipping_cents = $4, received = $5, agreed_at = $6, latest = NULL
       WHERE id = $1`,
      [row.id, JSON.stringify(terms.items), terms.discountCents, terms.shippingCents, terms.received, terms.at],
    );
  }
  if (version.lost) {
    await queries.query(
      "UPDATE won_sales SET version = $2, next = NULL, lost_at = COALESCE(lost_at, now()), updated_at = now() WHERE id = $1",
      [row.id, version.version],
    );
    if ((row.received || terms?.received) && !row.lost) await warnOfSale(store, queries, row, "refund_due");
    return;
  }
  await queries.query(
    "UPDATE won_sales SET version = $2, next = NULL, lost_at = NULL, returned_at = NULL, updated_at = now() WHERE id = $1",
    [row.id, version.version],
  );
}

/**
 * Ties a sale to the order that paid it. A Pix can arrive after its hour, when the sale already has other terms:
 * the order stays as it was paid, the last terms are kept beside it, and a person looks at the difference.
 */
export async function tieOrder(store: Store, queries: Queries, saleId: string, orderId: string) {
  const { rows } = await queries.query<SaleRow>(`SELECT ${saleColumns} FROM won_sales WHERE id = $1 FOR UPDATE`, [saleId]);
  const { rows: bought } = await queries.query<{ items: AgreedItem[]; discount: number; shipping: number; pickup: boolean }>(
    `SELECT discount_cents AS discount, shipping_cents AS shipping, pickup,
       (SELECT json_agg(json_build_object('sizeId', size_id, 'name', product_name, 'size', size_label,
          'priceCents', price_cents, 'quantity', quantity)) FROM order_items WHERE order_id = orders.id) AS items
     FROM orders WHERE id = $1`,
    [orderId],
  );
  const [row, order] = [rows[0], bought[0]];
  if (!row || !order) return;
  const now = inForce(row);
  // A pickup is free, and without an agreement the customer chose the shipping, so neither says what was agreed.
  const keepsShipping = order.pickup || now.shippingCents === null || now.shippingCents === order.shipping;
  const paid: Terms = {
    ...now,
    items: order.items,
    discountCents: order.discount,
    shippingCents: keepsShipping ? now.shippingCents : null,
  };
  const says = commercialOf(now, row);
  const late = commercialOf(paid, row) !== says;
  await queries.query(
    `UPDATE won_sales SET order_id = $2, items = $3, discount_cents = $4, shipping_cents = $5,
       late_at = CASE WHEN $6 THEN now() END, latest = CASE WHEN $6 THEN $7::jsonb ELSE latest END,
       late_terms = CASE WHEN $6 THEN $8 END, checked_terms = NULL, buyer = NULL, complete_at = NULL WHERE id = $1`,
    [saleId, orderId, JSON.stringify(paid.items), paid.discountCents, paid.shippingCents, late, JSON.stringify(now), says],
  );
  await forgetAsked(queries, saleId);
  if (late) await warnOfSale(store, queries, { ...row, order_id: orderId }, "changed_after_order");
}

const termsIn = ({ items, discountCents, shippingCents, received, at }: Terms): Terms => ({
  items,
  discountCents,
  shippingCents,
  received,
  at,
});

/** The terms of a message, with the prices of now, except for the candles in `kept`, whose prices were already agreed. */
async function termsOf(queries: Queries, sale: WonSale, kept: AgreedItem[]): Promise<Terms> {
  const items: AgreedItem[] = [];
  for (const [index, { sizeId, quantity }] of sale.items.entries()) {
    const known = kept.find((item) => item.sizeId === sizeId);
    if (known) {
      items.push({ ...known, quantity });
      continue;
    }
    // One that left the site is kept too: the team has to see it.
    const { rows } = await queries.query<{ name: string; label: string; price_cents: number | null }>(
      `SELECT products.name, product_sizes.label, product_sizes.price_cents
       FROM product_sizes JOIN products ON products.id = product_sizes.product_id WHERE product_sizes.id = $1`,
      [sizeId],
    );
    const size = rows[0];
    if (!size?.price_cents) throw new WrongField(`data.items.${index}.variantId`);
    items.push({ sizeId, name: size.name, size: size.label, priceCents: size.price_cents, quantity });
  }
  const { discountCents, shippingCents, receivedCents } = sale;
  const terms = { items, discountCents, shippingCents, received: receivedCents !== null, at: new Date().toISOString() };
  if (discountCents > saleCents(terms) * mostDiscount) throw new WrongField("data.discountCents");
  if (receivedCents !== null && receivedCents !== dueCents(terms)) throw new WrongField("data.receivedCents");
  return terms;
}

/** Whether somebody asked for new prices since the last version, which is looked at once the link expired. */
function asksForPrices(sale: Sale, { renewedAt, contact }: WonSale) {
  // Before `renewedAt`, the same sale again, of the same contact, was how to ask.
  if (renewedAt === undefined) return contact.id === sale.contact_id;
  if (renewedAt === null) return false;
  // The first time that comes may be of a request that was already answered in that other way.
  return sale.renewed_at ? renewedAt.getTime() !== sale.renewed_at.getTime() : renewedAt > sale.agreed_at;
}

/**
 * What a newer `sale.won` changes in the terms, compared with the last one that was taken. Null when it changes
 * nothing in them: then no limit is checked, and the prices and the link stay.
 */
async function newTerms(queries: Queries, sale: Sale, message: WonSale, agreed: AgreedItem[] | undefined): Promise<Terms | null> {
  const last = sale.latest ?? inForce(sale);
  const received = message.receivedCents !== null || sale.received_by_team;
  const says = (terms: Terms) =>
    commercial(message, message.receivedCents ?? (sale.received_by_team ? dueCents(terms) : null)) === commercialOf(terms, sale);
  if (sale.order_id) {
    if (says(inForce(sale))) return inForce(sale);
    if (says(last)) return last;
  } else {
    const lost = sale.next ? sale.next.lost : sale.lost;
    const renews = sale.over && !sale.next && asksForPrices(sale, message);
    if (says(last) && !lost && !renews) return null;
  }
  return termsOf(queries, message, agreed ?? (received ? last.items : []));
}

/** Keeps who the sale is of. It applies at once, even during a payment, because it changes nothing that is paid. */
async function keepContact(queries: Queries, sale: Sale, { contact }: WonSale) {
  // The address of somebody is not of whoever took their place.
  if (sale.buyer && isReplaced(sale, contact)) await queries.query("UPDATE won_sales SET buyer = NULL, complete_at = NULL WHERE id = $1", [sale.id]);
  await queries.query("UPDATE won_sales SET contact_id = $2, name = $3, whatsapp = $4, email = $5, updated_at = now() WHERE id = $1", [
    sale.id,
    contact.id,
    contact.name,
    contact.whatsapp,
    contact.email,
  ]);
}

/** Keeps what is said about a sale and changes nothing in it. At once too, even during a payment. */
async function keepMarks(queries: Queries, { id }: Sale, { requestId, renewedAt, linkSentAt, contact }: WonSale) {
  // A time that was answered is never forgotten, or it would look like a new request when it comes again.
  await queries.query(
    // The link went to the number of when that was told, which is not the one of its customer after a correction.
    `UPDATE won_sales SET request_id = $2, renewed_at = COALESCE($3, renewed_at), link_sent_at = $4,
       link_sent_to = CASE WHEN $4::timestamptz IS NULL OR erased_at IS NOT NULL THEN '' WHEN link_sent_at = $4 THEN link_sent_to ELSE $5 END
     WHERE id = $1`,
    [id, requestId, renewedAt?.toISOString() ?? null, linkSentAt?.toISOString() ?? null, contact.whatsapp],
  );
}

/**
 * Takes what superbaileys says of a sale, unless something as new is already here. `requestId` is the request that it
 * answers, when it came as an answer: a later one may already be written in the sale.
 */
export async function takeSale(store: Store, message: WonSale | LostSale, requestId?: string) {
  let ending = "";
  const applied = await store.database.transaction(async (queries) => {
    await queries.query(
      // Version 0 is older than any, so what comes next writes the terms. It is seen by nobody before that.
      `INSERT INTO won_sales (external_id, version, test, access_key) VALUES ($1, 0, $2, $3)
       ON CONFLICT (external_id) DO NOTHING`,
      [message.id, store.test, randomBytes(32).toString("base64url")],
    );
    const sale = await lockSale(store, queries, "external_id", message.id);
    if (!sale) return false;
    const asked = "lost" in message ? null : await lockAsked(queries, requestId ?? message.requestId);
    const finish = async () => {
      if (asked && !("lost" in message)) await finishAsked(queries, sale, asked, { contact: message.contact, received: message.receivedCents !== null });
    };
    if ((sale.erased && !sale.order_id) || message.version <= Math.max(sale.version, sale.next?.version ?? 0)) {
      await finish();
      return false;
    }
    let version: Version = { version: message.version, lost: true };
    if ("lost" in message) {
      await finishLost(queries, sale);
    } else {
      const terms = await newTerms(queries, sale, message, asked?.agreed);
      if (!sale.erased) await keepContact(queries, sale, message);
      await keepMarks(queries, sale, message);
      await finish();
      await endLoss(queries, sale.id, terms !== null);
      if (!terms && sale.next) {
        version = { ...sale.next, version: message.version };
      } else if (!terms) {
        await queries.query("UPDATE won_sales SET version = $2 WHERE id = $1", [sale.id, message.version]);
        return true;
      } else {
        version = { ...terms, version: message.version, lost: false };
      }
    }
    if (sale.order && !sale.order_id) {
      await queries.query("UPDATE won_sales SET next = $2, latest = COALESCE($3, latest), updated_at = now() WHERE id = $1", [
        sale.id,
        JSON.stringify(version),
        version.lost ? null : JSON.stringify(termsIn(version)),
      ]);
      // Nobody pays for what is over, or pays twice.
      if (version.lost || version.received) ending = sale.order.id;
      return false;
    }
    await settle(store, queries, sale, version);
    return !sale.order_id;
  });
  // A card in review, or a gateway that is silent, leaves the version waiting for how the payment ends.
  if (ending) await cancelWaiting(store, ending).catch(logged);
  const sale = await tellSale(store, message.id);
  return { applied: applied || (ending !== "" && sale.version === message.version && sale.state !== "ordered"), sale };
}

/** How a sale is, for superbaileys. */
export async function tellSale(store: Store, externalId: string): Promise<SaleAnswer> {
  return store.database.transaction(async (queries) => {
    const sale = await lockSale(store, queries, "external_id", externalId);
    if (!sale || sale.version === 0) throw new Refusal("not_found");
    return {
      id: sale.external_id,
      version: sale.version,
      state: stateOf(sale),
      pending: sale.next !== null,
      link: saleLink(store, sale),
      order: sale.order?.number ?? null,
      received: sale.received,
      itemsCents: saleCents(sale),
      discountCents: sale.discount_cents,
      problem: await problemOf(store, queries, sale),
    };
  });
}

export const saleLink = (store: Store, { id, access_key: key }: Pick<SaleRow, "id" | "access_key">) =>
  `${store.siteUrl}/venda/${id}#${key}`;

export function stateOf({ order_id: paid, order, lost }: Sale): SaleState {
  if (paid) return "ordered";
  if (order) return "paying";
  return lost ? "canceled" : "waiting";
}

export async function problemOf(store: Store, queries: Queries, sale: Sale): Promise<SaleProblem | null> {
  const state = stateOf(sale);
  if (state === "ordered") return sale.late ? "changed_after_order" : null;
  if (state === "canceled") return sale.received ? "refund_due" : null;
  // Whoever already paid gets the candles, whatever the site sells now.
  if (state === "paying" || sale.received) return null;
  if (sale.over) return "link_expired";
  if (!(await isSelling(store, queries))) return "not_for_sale";
  let soldOut = false;
  for (const { sizeId, quantity } of sale.items) {
    const item = await readItem(queries, sizeId, store.test);
    if (!item || item.sale === "off") return "not_for_sale";
    if (item.free < quantity) soldOut = true;
  }
  return soldOut ? "sold_out" : null;
}

/** A sale for whoever has its link. */
export async function openSale(store: Store, queries: Queries, id: string, key: string): Promise<Sale> {
  const sale = isUuid(id) ? await lockSale(store, queries, "id", id) : null;
  if (!sale || !sameKey(sale.access_key, key)) throw new Refusal("not_found");
  return sale;
}

export async function showSale(store: Store, id: string, key: string): Promise<AgreedSale> {
  return store.database.transaction(async (queries) => {
    const sale = await openSale(store, queries, id, key);
    return {
      state: stateOf(sale),
      problem: await problemOf(store, queries, sale),
      items: sale.items,
      itemsCents: saleCents(sale),
      discountCents: sale.discount_cents,
      shippingCents: sale.received ? (sale.shipping_cents ?? 0) : sale.shipping_cents,
      received: sale.received,
      pickup: !(sale.received && sale.shipping_cents),
      name: sale.name,
      whatsapp: sale.whatsapp,
      email: sale.email,
      known: hintOf(sale.buyer),
      order: sale.order && { number: sale.order.number, key: sale.order.key },
    };
  });
}

/** The sale for someone of the team, by its id here. */
async function ofTeam(store: Store, queries: Queries, id: string) {
  const sale = isUuid(id) ? await lockSale(store, queries, "id", id) : null;
  if (!sale || sale.version === 0) throw new Refusal("not_found");
  return sale;
}

const logSale = (queries: Queries, author: Author, sale: Sale, field: string) =>
  writeLog(queries, author, "sale", sale.external_id, [{ field, from: false, to: true }]);

/** The team says that the money came without the site. No message undoes it. An open Pix ends first. */
export async function markReceived(store: Store, author: Author, id: string) {
  const payable = (sale: Sale) => {
    if (sale.erased || !["waiting", "paying"].includes(stateOf(sale))) throw new Refusal("not_now");
    return sale;
  };
  const { order } = await store.database.transaction(async (queries) => {
    const sale = payable(await ofTeam(store, queries, id));
    // The change could be of a sale that nobody received yet.
    await refuseWaiting(queries, sale.id);
    return sale;
  });
  if (order) {
    await cancelWaiting(store, order.id, { received: true }).catch((error: unknown) => {
      throw error instanceof Refusal && error.problem === "card_checking" ? new Refusal("not_now") : error;
    });
  }
  await store.database.transaction(async (queries) => {
    const sale = payable(await ofTeam(store, queries, id));
    // Confirmed again in the meantime.
    if (sale.order) throw new Refusal("not_now");
    if (sale.received) return;
    await refuseWaiting(queries, sale.id);
    await queries.query(
      "UPDATE won_sales SET received_by_team_at = now(), returned_at = NULL, updated_at = now() WHERE id = $1",
      [sale.id],
    );
    await logSale(queries, author, sale, "received");
  });
}

/**
 * Someone looked at what changed in a sale after it was paid, or takes that back. `version` is the one they saw: with
 * another one there may be something else to look at.
 */
export async function markChecked(store: Store, author: Author, number: string, { version, checked }: Record<string, unknown>) {
  const problems: Record<string, FieldProblem> = {};
  if (typeof version !== "number") problems.version = "invalid";
  if (typeof checked !== "boolean") problems.checked = "invalid";
  if (Object.keys(problems).length > 0) throw new Refusal("invalid", problems);
  await store.database.transaction(async (queries) => {
    const order = await lockOrder(queries, "number", orderNumber(number));
    const { rows } = await queries.query<{ id: string }>("SELECT id FROM won_sales WHERE order_id = $1", [order.id]);
    const sale = rows[0] && (await lockSale(store, queries, "id", rows[0].id));
    if (!sale || order.status === "canceled") throw new Refusal("not_now");
    if (sale.version !== version) throw new Refusal("changed_elsewhere");
    if (!sale.late) throw new Refusal("not_now");
    const was = sale.late_terms === sale.checked_terms;
    if (was === checked) return;
    await queries.query("UPDATE won_sales SET checked_terms = CASE WHEN $2 THEN late_terms END WHERE id = $1", [sale.id, checked]);
    await logOrder(queries, author, order.number, { field: "saleChecked", from: was, to: checked === true });
  });
}

/** The team gave back the money of a sale that will not happen. */
export async function markSaleReturned(store: Store, author: Author, id: string) {
  await store.database.transaction(async (queries) => {
    const sale = await ofTeam(store, queries, id);
    if (stateOf(sale) !== "canceled" || !sale.received) throw new Refusal("not_now");
    await queries.query(
      `UPDATE won_sales SET returned_at = now(), received = false, received_by_team_at = NULL, updated_at = now()
       WHERE id = $1`,
      [sale.id],
    );
    await logSale(queries, author, sale, "returned");
  });
}

/** Ends the orders that nobody should pay any more, and applies the versions that waited for a payment which ended. */
export async function settleSales(store: Store) {
  // While a card is in review its order waits. It may have been refused since.
  const { rows: over } = await store.database.query<{ id: string }>(
    `SELECT orders.id FROM orders JOIN won_sales ON won_sales.id = orders.sale_id
     WHERE orders.status = 'awaiting_payment' AND ${isOver} AND NOT EXISTS (
       SELECT 1 FROM payments WHERE order_id = orders.id AND method = 'card' AND status IN ('creating', 'open')) LIMIT 50`,
  );
  for (const { id } of over) await cancelWaiting(store, id).catch(logged);
  const { rows } = await store.database.query<{ id: string }>(
    `SELECT id FROM won_sales WHERE next IS NOT NULL AND (order_id IS NOT NULL OR NOT EXISTS (
       SELECT 1 FROM orders WHERE sale_id = won_sales.id AND status = 'awaiting_payment')) LIMIT 50`,
  );
  for (const { id } of rows) await store.database.transaction((queries) => lockSale(store, queries, "id", id));
}
