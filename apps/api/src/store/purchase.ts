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
import { readCustomer } from "./customer.ts";
import { pixMinutes } from "./gateways.ts";
import { startPix } from "./payments.ts";
import { Refusal, unavailable } from "./refusal.ts";
import { type Item, isSelling, isUuid, readItem } from "./sale.ts";
import type { Store } from "./store.ts";

interface BoughtItem extends Item {
  quantity: number;
}

/** The items of a request in one fixed order, or null when they are not a bag. */
function parseItems(value: unknown): BagItem[] | null {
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

async function itemsForSale(store: Store, queries: Queries, wanted: BagItem[]): Promise<BoughtItem[]> {
  const ready = await isSelling(store, queries);
  const items: BoughtItem[] = [];
  for (const { sizeId, quantity } of wanted) {
    const item = ready ? await readItem(queries, sizeId, store.test) : null;
    if (!item || item.sale === "off") throw new Refusal("not_for_sale");
    items.push({ ...item, quantity });
  }
  if (items.some(({ free, quantity }) => free < quantity)) throw new Refusal("sold_out");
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

/** What a pickup is, in the place of what a carrier offers. */
async function pickupOption(queries: Queries): Promise<ShippingOption> {
  const { shipping } = await readSettings(queries);
  if (!shipping.pickup) throw new Refusal("no_pickup");
  return { id: "pickup", name: "Retirada em Florianópolis", priceCents: 0, days: Number(shipping.preparationDays) };
}

/**
 * Makes the order and holds its units. Then asks for the Pix, which can also be asked for later, as a card can.
 * `signedIn` is who asked for the order to be kept in their account.
 */
export async function createOrder(
  store: Store,
  body: Record<string, unknown>,
  signedIn: Customer | null = null,
): Promise<OrderAccess> {
  const fields = new Fields();
  const pickup = body.delivery === "pickup";
  if (!pickup && body.delivery !== "carrier") fields.refuse("delivery", "invalid");
  const customer = readCustomer(fields, body, pickup);
  const wanted = parseItems(body.items);
  const { requestKey } = body;
  const shippingId = pickup ? "pickup" : body.shippingId;
  const expected = (body.expected ?? {}) as { itemsCents?: unknown; shippingCents?: unknown };
  if (!wanted) fields.refuse("items", "invalid");
  if (!isUuid(requestKey)) fields.refuse("requestKey", "invalid");
  if (typeof shippingId !== "string" || !shippingId) fields.refuse("shippingId", "required");
  const { payment } = body;
  if (payment !== "pix" && !(payment === "card" && store.cards)) fields.refuse("payment", "invalid");
  if (!fields.valid || !wanted) throw new Refusal("invalid", fields.problems);

  // Not the way to pay, which can change after the order is made, nor the account, which can be left meanwhile.
  const hash = createHash("sha256").update(JSON.stringify([customer, wanted, shippingId])).digest("hex");
  const before = await findRequest(store.database, requestKey, hash);
  if (before) return before;
  if (body.account === true && signedIn?.email !== customer.email) throw new Refusal("signed_out");

  const items = await itemsForSale(store, store.database, wanted);
  const options = pickup ? [await pickupOption(store.database)] : await shippingOptions(store, items, customer.cep);
  const option = options.find(({ id }) => id === shippingId);
  if (!option || totalOf(items) !== expected.itemsCents || option.priceCents !== expected.shippingCents) {
    throw new Refusal("price_changed");
  }

  const made = await store.database.transaction(async (queries) => {
    // Whoever wants one of these sizes waits here, so the units counted next are the ones left. Everyone
    // takes them in the same order, so that two orders never wait for each other.
    await queries.query("SELECT 1 FROM product_sizes WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE", [
      wanted.map(({ sizeId }) => sizeId),
    ]);
    const same = await findRequest(queries, requestKey, hash);
    if (same) return { access: same, id: null };
    const now = await itemsForSale(store, queries, wanted);
    const itemsCents = totalOf(now);
    if (itemsCents !== expected.itemsCents) throw new Refusal("price_changed");

    const { rows } = await queries.query<{ id: string; number: number; key: string }>(
      `INSERT INTO orders (access_key, request_key, request_hash, test, name, email, whatsapp, cpf, cep, street,
         street_number, complement, district, city, state, items_cents, shipping_cents, total_cents,
         shipping_service, shipping_name, shipping_days, pickup, expires_at, customer_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22,
         now() + $23 * interval '1 minute', (SELECT "id" FROM customers WHERE "id" = $24))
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
        itemsCents + option.priceCents,
        option.id,
        option.name,
        option.days,
        pickup,
        pixMinutes,
        signedIn?.id ?? null,
      ],
    );
    const { id = "", number = 0, key = "" } = rows[0] ?? {};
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
    // With a Pix the email waits for its code.
    if (payment === "card") await (await announce(store, queries, id)).received();
    return { access: { number, key }, id };
  });

  if (made.id && payment === "pix") {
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
