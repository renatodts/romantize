import { createHash } from "node:crypto";
import { type AgreedItem, type BagItem, mostDiscount, type SaleFormStart, saleTotal } from "@romantize/core";
import { Fields, parseCep, parseEmail, parseState, parseWhatsapp } from "../admin/fields.ts";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { listForSale } from "../integration/products.ts";
import type { Buyer } from "./buyers.ts";
import { goesByCrm, type Writer } from "./crm-messages.ts";
import { parseCpf } from "./customer.ts";
import { parseItems } from "./purchase.ts";
import { Refusal } from "./refusal.ts";
import type { SaleAsked } from "./request-ends.ts";
import { isSelling, isUuid, readItem } from "./sale.ts";
import { lockSale, type Sale } from "./sales.ts";
import type { Store } from "./store.ts";

/** What somebody of the team typed about a purchase, understood. */
export interface TypedSale {
  id: string;
  contactId: string | null;
  contact: { name: string; whatsapp: string; email: string };
  buyer: Buyer;
  items: BagItem[];
  discountCents: number;
  shippingCents: number | null;
  received: boolean;
}

/** More than any purchase costs, as in the messages of superbaileys. */
const mostCents = 10_000_000;

const isCents = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= mostCents;

/** Reads the form. Only the candles and one way to talk with the customer are needed: the link asks for the rest. */
export function readSaleForm(body: Record<string, unknown>): TypedSale {
  const fields = new Fields();
  const text = (name: string, max: number) => fields.text(name, body[name], { max });
  const parsed = (name: string, read: (text: string) => string | null) => fields.parsed(name, body[name], read) ?? "";
  const pickup = body.delivery === "pickup";
  if (!pickup && body.delivery !== "carrier") fields.refuse("delivery", "invalid");
  const contact = { name: text("name", 120), whatsapp: parsed("whatsapp", parseWhatsapp), email: parsed("email", parseEmail) };
  if (contact.email.length > 200) fields.refuse("email", "too_long");
  if (!contact.whatsapp && !contact.email) fields.refuse("whatsapp", "required");
  const address = {
    cep: parsed("cep", parseCep),
    street: text("street", 120),
    number: text("number", 20),
    complement: text("complement", 60),
    district: text("district", 80),
    city: text("city", 80),
    state: parsed("state", parseState),
  };
  const noAddress = { cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" };
  const cpf = parsed("cpf", parseCpf);
  const shippingId = pickup ? "" : text("shippingId", 100);
  const items = parseItems(body.items);
  if (!items) fields.refuse("items", Array.isArray(body.items) && body.items.length === 0 ? "required" : "invalid");
  const { discountCents, contactId, received } = body;
  if (!isCents(discountCents)) fields.refuse("discountCents", "invalid");
  // Nobody pays for a pickup to be sent.
  const shippingCents = pickup ? null : (body.shippingCents ?? null);
  if (shippingCents !== null && !isCents(shippingCents)) fields.refuse("shippingCents", "invalid");
  if (typeof received !== "boolean") fields.refuse("received", "invalid");
  const id = typeof body.id === "string" ? body.id.toLowerCase() : "";
  if (!isUuid(id)) fields.refuse("id", "invalid");
  if (!fields.valid || !items || !isCents(discountCents)) throw new Refusal("invalid", fields.problems);
  return {
    id,
    contactId: typeof contactId === "string" && contactId ? contactId.slice(0, 200) : null,
    contact,
    buyer: { cpf, pickup, ...(pickup ? noAddress : address), shippingId },
    items,
    discountCents,
    shippingCents: shippingCents as number | null,
    received: received === true,
  };
}

/** Tells a repeated request from another one that came with the same id. */
export const hashOf = (...content: unknown[]) => createHash("sha256").update(JSON.stringify(content)).digest("hex");

/**
 * The candles at the prices of now, but for those of `kept`, whose prices were agreed. A `new` sale takes only what can be
 * bought now, with the units that are left. In a `change` the units are not counted, because the CRM does not count them
 * either. Of what was `paid` only the price matters.
 */
export async function priceItems(store: Store, queries: Queries, items: BagItem[], kept: AgreedItem[], as: "new" | "change" | "paid"): Promise<AgreedItem[]> {
  const isOpen = await isSelling(store, queries);
  const priced: AgreedItem[] = [];
  let soldOut = false;
  for (const { sizeId, quantity } of items) {
    const known = kept.find((item) => item.sizeId === sizeId);
    if (known) {
      priced.push({ ...known, quantity });
      continue;
    }
    const item = await readItem(queries, sizeId, store.test, as === "paid");
    if (!item?.priceCents || (as !== "paid" && (!isOpen || item.sale === "off"))) throw new Refusal("not_for_sale");
    if (as === "new" && item.free < quantity) soldOut = true;
    priced.push({ sizeId, name: item.name, size: item.label, priceCents: item.priceCents, quantity });
  }
  if (soldOut) throw new Refusal("sold_out");
  return priced;
}

/** Refuses what the store would not take back from superbaileys, and what is not what was on the screen. */
export function checkTotal({ discountCents, shippingCents }: TypedSale, items: AgreedItem[], shown: unknown) {
  if (discountCents > saleTotal(items, 0, null) * mostDiscount) throw new Refusal("invalid", { discountCents: "invalid" });
  if (saleTotal(items, discountCents, shippingCents) !== shown) throw new Refusal("price_changed");
}

/** The id of a contact that was chosen, while it still is who was typed: superbaileys prefers it to the number. */
async function sureContact({ test }: Store, queries: Queries, { contactId, contact }: TypedSale) {
  const { rows } = await queries.query<{ whatsapp: string; email: string }>(
    "SELECT whatsapp, email FROM contacts WHERE external_id = $1 AND test = $2 AND deleted_at IS NULL AND erased_at IS NULL",
    [contactId, test],
  );
  const known = rows[0];
  if (!known) return null;
  const isSame = known.whatsapp ? known.whatsapp === contact.whatsapp : known.email !== "" && known.email === contact.email;
  return isSame ? contactId : null;
}

/** What superbaileys is asked. Field by field, so that no CPF or address goes by a mistake. */
export async function askedOf(
  store: Store,
  queries: Queries,
  author: Writer,
  typed: TypedSale,
  items: AgreedItem[],
  sale: { id: string; version: number } | null,
): Promise<SaleAsked> {
  const { id, contact, discountCents, shippingCents, received } = typed;
  return {
    requestId: id,
    saleId: sale?.id ?? null,
    saleVersion: sale?.version ?? null,
    contact: {
      id: await sureContact(store, queries, typed),
      name: contact.name || null,
      whatsapp: contact.whatsapp || null,
      email: contact.email || null,
    },
    items: items.map(({ sizeId, quantity }) => ({ variantId: sizeId, quantity })),
    discountCents,
    shippingCents,
    received,
    receivedCents: received ? saleTotal(items, discountCents, shippingCents) : null,
    requestedBy: author.name,
    requestedById: author.id.slice(0, 100),
  };
}

const unknown = { cpf: "", cep: "", street: "", number: "", complement: "", district: "", city: "", state: "", shippingId: "" };

type Known = NonNullable<SaleFormStart["known"]>;

function buyerOf(buyer: Buyer | null): Pick<Known, keyof typeof unknown | "delivery"> {
  if (!buyer) return { ...unknown, delivery: "carrier" };
  const { cpf, cep, street, number, complement, district, city, state, shippingId, pickup } = buyer;
  return { cpf, cep, street, number, complement, district, city, state, shippingId, delivery: pickup ? "pickup" : "carrier" };
}

/** What the form of a new sale, of a correction, or of a change starts with. */
export async function startForm(store: Store, { sale: saleId, request: requestId }: { sale?: string; request?: string }): Promise<SaleFormStart> {
  if (!store.crmSales) throw new Refusal("not_now");
  const { products } = await listForSale(store);
  const candles = products.map(({ variantId, variant, status, ...candle }) => ({
    sizeId: variantId,
    size: variant,
    sale: status as SaleFormStart["candles"][number]["sale"],
    name: candle.name,
    priceCents: candle.priceCents,
    available: candle.available,
  }));
  const known = saleId ? await ofSale(store, saleId) : requestId ? await ofRequest(store, requestId) : null;
  // The link of a sale keeps its prices while it is valid. After that they are the ones of now.
  for (const { sizeId, name, size, priceCents } of known?.keeps ? known.items : []) {
    const candle = candles.find((one) => one.sizeId === sizeId);
    if (candle) candle.priceCents = priceCents;
    else candles.push({ sizeId, name, size, priceCents, sale: "off", available: null });
  }
  const { shipping } = await readSettings(store.database);
  const { keeps: _, ...start } = known ?? { keeps: false };
  const card = { test: store.test, whatsapp: "known" };
  return {
    candles,
    pickup: shipping.pickup,
    whatsappBy: goesByCrm(store, card) ? "crm" : "app",
    test: store.test,
    known: known ? (start as Known) : null,
  };
}

async function ofSale(store: Store, id: string) {
  const sale = isUuid(id) ? await store.database.transaction((queries) => lockSale(store, queries, "id", id)) : null;
  if (!sale || sale.version === 0) throw new Refusal("not_found");
  if (!mayEdit(sale)) throw new Refusal("not_now");
  return {
    keeps: !sale.over,
    contactId: sale.contact_id,
    name: sale.name,
    whatsapp: sale.whatsapp,
    email: sale.email,
    ...buyerOf(sale.buyer),
    items: sale.items,
    discountCents: sale.discount_cents,
    shippingCents: sale.shipping_cents,
    received: false,
    version: sale.version,
  };
}

/** Whether a sale waits for a customer who paid nothing, and nobody has to say who that is before. */
export const mayEdit = (sale: Pick<Sale, "order" | "order_id" | "lost" | "erased" | "received" | "buyer">) =>
  !sale.buyer?.held && !sale.order && !sale.order_id && !sale.lost && !sale.erased && !sale.received;

async function ofRequest(store: Store, id: string) {
  const { rows } = isUuid(id)
    ? await store.database.query<{ request: SaleAsked; agreed: AgreedItem[]; buyer: Buyer | null }>(
        "SELECT request, agreed, buyer FROM sale_requests WHERE id = $1 AND kind = 'create' AND state = 'refused' AND NOT in_doubt",
        [id],
      )
    : { rows: [] };
  const row = rows[0];
  if (!row) throw new Refusal("not_found");
  const { contact, discountCents, shippingCents, received } = row.request;
  return {
    keeps: false,
    contactId: contact.id,
    name: contact.name ?? "",
    whatsapp: contact.whatsapp ?? "",
    email: contact.email ?? "",
    ...buyerOf(row.buyer),
    items: row.agreed,
    discountCents,
    shippingCents,
    received,
  };
}
