import { bagLimits } from "@romantize/core";
import { parseEmail, parseWhatsapp } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { record } from "../store/outside.ts";
import { isUuid } from "../store/sale.ts";
import { type LostSale, type WonSale, WrongField } from "../store/sales.ts";

import type { ChangedContact, DeletedContact } from "./contacts.ts";

export type Message =
  | { type: "contact.changed"; data: ChangedContact }
  | { type: "contact.deleted"; data: DeletedContact }
  | { type: "sale.won"; data: WonSale }
  | { type: "sale.lost"; data: LostSale };

/** Reads the body of a message. Throws a `WrongField` at the first thing it cannot understand. */
export function readMessage(body: unknown): Message {
  const { type, data: given } = record(body);
  const data = record(given);
  if (type !== "contact.changed" && type !== "contact.deleted" && type !== "sale.won" && type !== "sale.lost") {
    throw new WrongField("type");
  }
  const id = readId(data.id, "data.id");
  const { version } = data;
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) throw new WrongField("data.version");
  if (type === "contact.deleted") return { type, data: { id, version, deleted: true } };
  if (type === "contact.changed") return { type, data: { ...readContact(data, "data"), version } };
  if (type === "sale.lost") return { type, data: { id, version, lost: true } };
  const discountCents = readCents(data.discountCents, "data.discountCents") ?? 0;
  const shippingCents = readCents(data.shippingCents, "data.shippingCents");
  if (![true, false, null, undefined].includes(data.received as boolean)) throw new WrongField("data.received");
  const receivedCents = data.received ? readCents(data.receivedCents, "data.receivedCents") : null;
  if (data.received && receivedCents === null) throw new WrongField("data.receivedCents");
  const contact = readContact(data.contact, "data.contact");
  return { type, data: { id, version, contact, items: readItems(data.items), discountCents, shippingCents, receivedCents } };
}

function readId(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 200 || value.includes("\0")) throw new WrongField(field);
  return value;
}

/** Null when it did not come. */
function readCents(value: unknown, field: string) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 10_000_000) throw new WrongField(field);
  return value;
}

/** What is not a phone number or an email is left empty, because the customer can still correct it. */
function readContact(value: unknown, field: string) {
  const { id, name, whatsapp, email } = record(value);
  const text = (given: unknown) => (typeof given === "string" ? given.replaceAll("\0", "").trim().replace(/\s+/g, " ") : "");
  return {
    id: readId(id, `${field}.id`),
    name: text(name).slice(0, 120),
    whatsapp: parseWhatsapp(text(whatsapp)) ?? "",
    email: parseEmail(text(email).slice(0, 201)) ?? "",
  };
}

function readItems(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > bagLimits.sizes) throw new WrongField("data.items");
  const items: WonSale["items"] = [];
  for (const [index, entry] of value.entries()) {
    // The contract speaks of variants, so that it fits any store. Here they are sizes.
    const { variantId: sizeId, quantity } = record(entry);
    if (!isUuid(sizeId) || items.some((item) => item.sizeId === sizeId)) throw new WrongField(`data.items.${index}.variantId`);
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > bagLimits.units) {
      throw new WrongField(`data.items.${index}.quantity`);
    }
    items.push({ sizeId, quantity });
  }
  return items;
}

interface Noted {
  direction: "in" | "read" | "out";
  id: string;
  type: string;
  subject: string;
  version?: number | null;
  result: "applied" | "ignored" | "refused" | "sent" | "simulated" | "failed";
  problem?: string;
}

const short = (text: unknown) => (typeof text === "string" ? text.replaceAll("\0", "").slice(0, 200) : "");

/** Keeps what happened with a message, for the team to follow. Never what it said. */
export async function noteMessage(queries: Queries, { direction, id, type, subject, version, result, problem }: Noted) {
  await queries.query(
    `INSERT INTO integration_messages (direction, message_id, type, subject, version, result, problem)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [direction, short(id), short(type), short(subject), version ?? null, result, short(problem)],
  );
}
