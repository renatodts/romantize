import { createHash, randomBytes } from "node:crypto";
import {
  type BagItem,
  bagLimits,
  type OrderAccess,
  type OrderStatus,
  type ShippingOption,
  type ShippingQuote,
} from "@romantize/core";
import { rememberPurchase } from "../account/addresses.ts";
import type { Customer } from "../account/auth.ts";
import { Fields, parseCep } from "../admin/fields.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { announce } from "./announce.ts";
import { sureOf } from "./buyers.ts";
import { readCustomer } from "./customer.ts";
import { pixMinutes } from "./gateways.ts";
import { logged } from "./outside.ts";
import { payOutside, startPix } from "./payments.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { lossOf } from "./request-ends.ts";
import { type Item, isSelling, isUuid, readItem } from "./sale.ts";
import { agreementOf, lockSale, openSale, type Sale, saleCents, stateOf } from "./sales.ts";
import type { Store } from "./store.ts";
import { refuseHoarding, type Visitor } from "./visitors.ts";

interface BoughtItem extends Item {
  quantity: number;
}

/** The items of a request in one fixed order, or null when they are not a bag. */
export function parseItems(value: unknown): BagItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > bagLimits.sizes) return null;
  const items: BagItem[] = [];
  for (const entry of value) {
    const { sizeId, quantity } = (entry ?? {}) as Record<string, unknown>;
    if (!isUuid(sizeId) || items.some((item) => item.sizeId === sizeId)) return null;
    if (typeof quantity !== "number" || !Number.isInteger(quantity)) return null;
    if (quantity < 1 || quantity > bagLimits.units) return null;
    items.push({ sizeId, quantity });
  }
  return items.sort((a, b) => (a.sizeId < b.sizeId ? -1 : 1));
}

async function itemsForSale(store: Store, queries: Queries, wanted: BagItem[], sale: Sale | null = null): Promise<BoughtItem[]> {
  if (sale?.received) return itemsPaidFor(store, queries, sale);
  const ready = await isSelling(store, queries);
  const items: BoughtItem[] = [];
  for (const { sizeId, quantity } of wanted) {
    const item = ready ? await readItem(queries, sizeId, store.test) : null;
    if (!item || item.sale === "off") throw new Refusal("not_for_sale");
    const agreed = sale?.items.find((one) => one.sizeId === sizeId);
    items.push({ ...item, quantity, priceCents: agreed?.priceCents ?? item.priceCents });
  }
  if (items.some(({ free, quantity }) => free < quantity)) throw new Refusal("sold_out");
  return items;
}

/** The candles of a sale whose money already came. They go even if the site no longer sells them. */
async function itemsPaidFor(store: Store, queries: Queries, sale: Sale): Promise<BoughtItem[]> {
  const items: BoughtItem[] = [];
  for (const { sizeId, quantity, priceCents } of sale.items) {
    const item = await readItem(queries, sizeId, store.test, true);
    if (!item) throw new Refusal("not_for_sale");
    items.push({ ...item, quantity, priceCents });
  }
  return items;
}

const totalOf = (items: BoughtItem[]) => items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);

export async function quote(store: Store, body: Record<string, unknown>): Promise<ShippingQuote> {
  const fields = new Fields();
  const cep = fields.parsed("cep", body.cep, parseCep);
  if (!cep) throw new Refusal("invalid", { cep: fields.problems.cep ?? "required" });
  const wanted = parseItems(body.items);
  if (!wanted) throw new Refusal("invalid", { items: "invalid" });
  const items = await itemsForSale(store, store.database, wanted);
  return { itemsCents: totalOf(items), options: await shippingOptions(store, items, cep) };
}

async function shippingOptions(store: Store, items: BoughtItem[], toCep: string): Promise<ShippingOption[]> {
  const { shipping, company } = await readSettings(store.database);
  const options = await store
    .quoteShipping({ items, fromCep: shipping.originCep.replace("-", ""), toCep, contact: company.email })
    .catch(unavailable);
  if (options.length === 0) throw new Refusal("no_shipping");
  const preparation = Number(shipping.preparationDays);
  return options
    .map((option) => ({ ...option, days: option.days + preparation }))
    .sort((a, b) => a.priceCents - b.priceCents || a.days - b.days);
}

/** What a sale agreed with is the way that the team chose, or else the cheapest, at the agreed price. */
function agreedShipping(options: ShippingOption[], { received, shipping_cents: agreed, buyer }: Sale) {
  const chosen = options.find(({ id }) => id === sureOf(buyer)?.shippingId) ?? options[0];
  if (!chosen || (agreed === null && !received)) return options;
  return [{ ...chosen, priceCents: agreed ?? 0 }];
}

/** Whoever has the link asks how the candles of the sale can be sent. */
export async function quoteSale(store: Store, id: string, key: string, body: Record<string, unknown>): Promise<ShippingQuote> {
  const fields = new Fields();
  const cep = fields.parsed("cep", body.cep, parseCep);
  if (!cep) throw new Refusal("invalid", { cep: fields.problems.cep ?? "required" });
  const sale = await store.database.transaction((queries) => openSale(store, queries, id, key));
  if (stateOf(sale) !== "waiting") throw new Refusal("sale_over");
  const items = await itemsForSale(store, store.database, bagOf(sale), sale);
  return { itemsCents: totalOf(items), options: agreedShipping(await shippingOptions(store, items, cep), sale) };
}

const bagOf = ({ items }: Sale) => parseItems(items) ?? [];

/** Makes the order of a sale, or answers the one that it already has. */
export async function orderSale(store: Store, id: string, key: string, body: Record<string, unknown>): Promise<OrderAccess> {
  const sale = await store.database.transaction((queries) => openSale(store, queries, id, key));
  if (sale.order) return { number: sale.order.number, key: sale.order.key };
  if (sale.lost || (sale.over && !sale.received)) throw new Refusal("sale_over");
  // The page shows only a part of a CPF that the team already knows.
  const cpf = body.cpf || sureOf(sale.buyer)?.cpf;
  return createOrder(store, { ...body, cpf, items: sale.items, account: false }, null, sale);
}

/** How the candles of a form of the team can be sent, whatever is left of them. */
export async function quoteForTeam(store: Store, body: Record<string, unknown>): Promise<ShippingQuote> {
  const fields = new Fields();
  const cep = fields.parsed("cep", body.cep, parseCep);
  if (!cep) throw new Refusal("invalid", { cep: fields.problems.cep ?? "required" });
  const wanted = parseItems(body.items);
  if (!wanted) throw new Refusal("invalid", { items: "invalid" });
  const items: BoughtItem[] = [];
  for (const { sizeId, quantity } of wanted) {
    const item = await readItem(store.database, sizeId, store.test, true);
    if (!item || item.sale === "off") throw new Refusal("not_for_sale");
    items.push({ ...item, quantity });
  }
  return { itemsCents: totalOf(items), options: await shippingOptions(store, items, cep) };
}

/**
 * Makes the paid order of a sale that was received with everything that an order needs, as its link would. Answers the
 * one it already has. While no carrier answers it is tried again, and when it is refused the link completes it.
 */
export async function completeSale(store: Store, id: string) {
  const sale = isUuid(id) ? await store.database.transaction((queries) => lockSale(store, queries, "id", id)) : null;
  if (!sale) throw new Refusal("not_found");
  if (sale.order) return { order: sale.order.number };
  if (!sale.completes) throw new Refusal("not_now");
  const buyer = sureOf(sale.buyer);
  const stop = () => store.database.query("UPDATE won_sales SET complete_at = NULL WHERE id = $1", [id]);
  try {
    if (!buyer || !sale.received || stateOf(sale) !== "waiting") throw new Refusal("not_now");
    const { name, whatsapp, email, items } = sale;
    const option = buyer.pickup
      ? await pickupOption(store.database)
      : agreedShipping(await shippingOptions(store, await itemsPaidFor(store, store.database, sale), buyer.cep), sale)[0];
    const { number } = await createOrder(
      store,
      {
        ...buyer,
        name,
        whatsapp,
        email,
        items,
        delivery: buyer.pickup ? "pickup" : "carrier",
        shippingId: option?.id,
        requestKey: id,
        expected: { itemsCents: saleCents(sale), discountCents: sale.discount_cents, shippingCents: option?.priceCents },
      },
      null,
      sale,
    );
    return { order: number };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const isLate = !buyer?.until || Date.parse(buyer.until) < Date.now();
    if (error.problem !== "unavailable" || isLate) await stop();
    throw error;
  }
}

/** Makes the orders that no page made. */
export async function completeSales(store: Store) {
  const { rows } = await store.database.query<{ id: string }>(
    `UPDATE won_sales SET complete_at = now() + interval '1 minute'
     WHERE id IN (SELECT id FROM won_sales WHERE complete_at <= now() AND test = $1 LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING id`,
    [store.test],
  );
  for (const { id } of rows) await completeSale(store, id).catch(logged);
}

/** What a pickup is, in the place of what a carrier offers. */
async function pickupOption(queries: Queries): Promise<ShippingOption> {
  const { shipping } = await readSettings(queries);
  if (!shipping.pickup) throw new Refusal("no_pickup");
  return { id: "pickup", name: "Retirada em Florianópolis", priceCents: 0, days: Number(shipping.preparationDays) };
}

/**
 * Makes the order and holds its units. Then asks for the Pix, which can also be asked for later, as a card can.
 * `signedIn` is who asked for the order to be kept in their account. `visitor` is null where nobody is counted, as
 * in a sale that the team agreed on.
 */
export async function createOrder(
  store: Store,
  body: Record<string, unknown>,
  signedIn: Customer | null = null,
  sale: Sale | null = null,
  visitor: Visitor | null = null,
): Promise<OrderAccess> {
  const fields = new Fields();
  const pickup = body.delivery === "pickup";
  if (!pickup && body.delivery !== "carrier") fields.refuse("delivery", "invalid");
  const customer = readCustomer(fields, body, pickup);
  const wanted = parseItems(body.items);
  const { requestKey } = body;
  const shippingId = pickup ? "pickup" : body.shippingId;
  const expected = (body.expected ?? {}) as Record<string, unknown>;
  if (!wanted) fields.refuse("items", "invalid");
  if (!isUuid(requestKey)) fields.refuse("requestKey", "invalid");
  if (typeof shippingId !== "string" || !shippingId) fields.refuse("shippingId", "required");
  const { payment } = body;
  if (!sale?.received && payment !== "pix" && !(payment === "card" && store.cards)) fields.refuse("payment", "invalid");
  if (!fields.valid || !wanted) throw new Refusal("invalid", fields.problems);

  // Not the way to pay, which can change after the order is made, nor the account, which can be left meanwhile.
  const content = [customer, wanted, shippingId, ...(sale ? [sale.id, agreementOf(sale)] : [])];
  const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  const before = await findRequest(store.database, requestKey, hash);
  if (before) return before;
  if (body.account === true && signedIn?.email !== customer.email) throw new Refusal("signed_out");

  const items = await itemsForSale(store, store.database, wanted, sale);
  // The shipping of a received sale is part of the money that came.
  if (pickup && sale?.received && sale.shipping_cents) throw new Refusal("no_pickup");
  const offered = pickup ? [await pickupOption(store.database)] : await shippingOptions(store, items, customer.cep);
  const options = sale && !pickup ? agreedShipping(offered, sale) : offered;
  const option = options.find(({ id }) => id === shippingId);
  const discountCents = sale?.discount_cents ?? 0;
  if (sale && discountCents !== expected.discountCents) throw new Refusal("price_changed");
  if (!option || totalOf(items) !== expected.itemsCents || option.priceCents !== expected.shippingCents) {
    throw new Refusal("price_changed");
  }

  const made = await store.database.transaction(async (queries) => {
    if (sale) {
      // Before the sizes, as everyone who locks both does.
      const latest = await lockSale(store, queries, "id", sale.id);
      if (latest?.order) return { access: { number: latest.order.number, key: latest.order.key }, id: null };
      if (!latest || latest.lost || agreementOf(latest) !== agreementOf(sale)) {
        throw new Refusal("price_changed");
      }
      const loss = await lossOf(queries, sale.id);
      if (loss === "told") throw new Refusal("sale_over");
      // A customer who goes on did not give up. Nobody goes on by themselves.
      if (loss === "asking" && requestKey === sale.id) throw new Refusal("unavailable");
    }
    // Whoever wants one of these sizes waits here, so the units counted next are the ones left. Everyone
    // takes them in the same order, so that two orders never wait for each other.
    await queries.query("SELECT 1 FROM product_sizes WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE", [
      wanted.map(({ sizeId }) => sizeId),
    ]);
    const same = await findRequest(queries, requestKey, hash);
    if (same) return { access: same, id: null };
    if (visitor) await refuseHoarding(queries, visitor, wanted);
    const now = await itemsForSale(store, queries, wanted, sale);
    const itemsCents = totalOf(now);
    if (itemsCents !== expected.itemsCents) throw new Refusal("price_changed");

    const { rows } = await queries.query<{ id: string; number: number; key: string }>(
      `INSERT INTO orders (access_key, request_key, request_hash, test, name, email, whatsapp, cpf, cep, street,
         street_number, complement, district, city, state, items_cents, shipping_cents, total_cents,
         shipping_service, shipping_name, shipping_days, pickup, expires_at, customer_id, sale_id, discount_cents)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22,
         now() + $23 * interval '1 minute', (SELECT "id" FROM customers WHERE "id" = $24), $25, $26)
       RETURNING id, number, access_key AS key`,
      [
        randomBytes(32).toString("base64url"),
        requestKey,
        hash,
        store.test,
        customer.name,
        customer.email,
        customer.whatsapp,
        customer.cpf,
        customer.cep,
        customer.street,
        customer.number,
        customer.complement,
        customer.district,
        customer.city,
        customer.state,
        itemsCents,
        option.priceCents,
        itemsCents + option.priceCents - discountCents,
        option.id,
        option.name,
        option.days,
        pickup,
        pixMinutes,
        signedIn?.id ?? null,
        sale?.id ?? null,
        discountCents,
      ],
    );
    const { id = "", number = 0, key = "" } = rows[0] ?? {};
    // Before the sizes are let go, so that whoever waits for them counts this one.
    visitor?.made(id);
    for (const item of now) {
      await queries.query(
        `INSERT INTO order_items (order_id, size_id, product_name, size_label, price_cents, quantity)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, item.sizeId, item.name, item.label, item.priceCents, item.quantity],
      );
    }
    if (signedIn && body.account === true && body.remember === true) {
      await rememberPurchase(queries, signedIn.id, customer, pickup);
    }
    if (sale?.received) await payOutside(store, queries, id);
    // With a Pix the email waits for its code.
    else if (payment === "card") await (await announce(store, queries, id)).received();
    return { access: { number, key }, id };
  });

  if (made.id && payment === "pix" && !sale?.received) {
    // The order exists either way, and its page offers to try again.
    await startPix(store, made.id).catch((error: unknown) => {
      if (!(error instanceof Refusal)) console.error("pix not started", error instanceof Error ? error.name : "");
    });
  }
  return made.access;
}

/** The order this request already made. Refuses a key that came with something else, or whose order is over. */
async function findRequest(queries: Queries, requestKey: unknown, hash: string): Promise<OrderAccess | null> {
  const { rows } = await queries.query<OrderAccess & { hash: string; status: OrderStatus }>(
    "SELECT number, access_key AS key, request_hash AS hash, status FROM orders WHERE request_key = $1",
    [requestKey],
  );
  const row = rows[0];
  if (!row) return null;
  if (row.hash !== hash || ["expired", "canceled"].includes(row.status)) throw new Refusal("request_reused");
  return { number: row.number, key: row.key };
}
