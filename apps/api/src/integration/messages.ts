import { bagLimits } from "@romantize/core";
import { parseEmail, parseWhatsapp } from "../admin/fields.ts";
import type { Queries } from "../database.ts";
import { codeOf, record } from "../store/outside.ts";
import { isUuid } from "../store/sale.ts";
import { type LostSale, type WonSale, WrongField } from "../store/sales.ts";

import type { ChangedContact, DeletedContact } from "./contacts.ts";

export type Message =
  | { type: "contact.changed"; data: ChangedContact }
  | { type: "contact.deleted"; data: DeletedContact }
  | { type: "sale.won"; data: WonSale }
  | { type: "sale.lost"; data: LostSale }
  | { type: "message.changed"; data: ChangedMessage };

/** How a WhatsApp message that the store asked for ended. */
export interface ChangedMessage {
  requestId: string;
  status: "sent" | "failed";
  /** A code, or empty. `unknown` is that it does not know. */
  error: string;
}

/** Reads the body of a message. Throws a `WrongField` at the first thing it cannot understand. */
export function readMessage(body: unknown): Message {
  const { type, data: given } = record(body);
  const data = record(given);
  if (type === "message.changed") {
    const { requestId, status } = data;
    if (!isUuid(requestId)) throw new WrongField("data.requestId");
    if (status !== "sent" && status !== "failed") throw new WrongField("data.status");
    return { type, data: { requestId, status, error: status === "failed" ? codeOf(data.error) : "" } };
  }
  if (type !== "contact.changed" && type !== "contact.deleted" && type !== "sale.won" && type !== "sale.lost") {
    throw new WrongField("type");
  }
  const id = readId(data.id, "data.id");
  const { version } = data;
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) throw new WrongField("data.version");
  if (type === "contact.deleted") return { type, data: { id, version, deleted: true } };
  if (type === "contact.changed") return { type, data: { ...readContact(data, "data"), version, conversationUrl: readAddress(data.conversationUrl) } };
  if (type === "sale.lost") return { type, data: { id, version, lost: true } };
  const discountCents = readCents(data.discountCents, "data.discountCents") ?? 0;
  const shippingCents = readCents(data.shippingCents, "data.shippingCents");
  if (![true, false, null, undefined].includes(data.received as boolean)) throw new WrongField("data.received");
  const receivedCents = data.received ? readCents(data.receivedCents, "data.receivedCents") : null;
  if (data.received && receivedCents === null) throw new WrongField("data.receivedCents");
  const contact = readContact(data.contact, "data.contact");
  const { requestId = null } = data;
  if (requestId !== null && !isUuid(requestId)) throw new WrongField("data.requestId");
  const marks = {
    requestId,
    // Without it, superbaileys does not know the rule yet, which is not the same as nobody having asked.
    renewedAt: data.renewedAt === undefined ? undefined : readTime(data.renewedAt, "data.renewedAt"),
    linkSentAt: readTime(data.linkSentAt, "data.linkSentAt"),
  };
  return { type, data: { id, version, contact, items: readItems(data.items), discountCents, shippingCents, receivedCents, ...marks } };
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

/** A time in ISO 8601 with its zone, or null when it did not come. */
function readTime(value: unknown, field: string) {
  if (value === undefined || value === null) return null;
  const isTime = typeof value === "string" && /^20\d\d-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,9})?)?(Z|[+-]\d\d:\d\d)$/.test(value);
  const time = new Date(isTime ? value : Number.NaN);
  // February 30 would become March 2.
  const day = isTime ? value.slice(0, 10) : "";
  if (Number.isNaN(time.getTime()) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw new WrongField(field);
  return time;
}

/** An address in https, or empty. */
function readAddress(value: unknown) {
  if (typeof value !== "string" || value.length > 1000 || value.includes("\0") || !URL.canParse(value)) return "";
  return new URL(value).protocol === "https:" ? value : "";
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
