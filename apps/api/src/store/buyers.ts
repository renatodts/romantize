import type { Address, KnownBuyer } from "@romantize/core";
import type { Queries } from "../database.ts";
import { foldText } from "./folding.ts";

/** How to talk with somebody, as the CRM keeps it. */
export interface Contact {
  name: string;
  /** Digits only, or empty. */
  whatsapp: string;
  email: string;
}

/** What the team knows of who buys, before the order. Texts are empty where nothing is known. Never told to the CRM. */
export interface Buyer extends Address {
  /** 11 digits, or empty. */
  cpf: string;
  pickup: boolean;
  /** The way to send that the team chose, or empty. */
  shippingId: string;
  /** Who was typed, while the CRM has somebody else in the sale and nobody said that they are the same person. */
  held?: Contact;
  /** Until when its paid order is tried, in ISO 8601. */
  until?: string;
}

/** For how long the paid order of a sale is tried without a person. */
export const triesForMs = 60 * 60_000;

/** A mobile number also without its ninth digit, which is how old contacts are kept. */
const shortPhone = (whatsapp: string) => (whatsapp.length === 13 ? whatsapp.slice(0, 4) + whatsapp.slice(5) : whatsapp);
const isSamePhone = (a: string, b: string) => a !== "" && shortPhone(a) === shortPhone(b);

const firstName = (name: string) => foldText(name).split(" ")[0] ?? "";

/** Whether the CRM has, in the place of who was typed, somebody who may be another person. */
export function isOther(typed: Contact, found: Contact) {
  if (typed.whatsapp && !isSamePhone(typed.whatsapp, found.whatsapp)) return true;
  if (typed.email && typed.email !== found.email) return true;
  return Boolean(typed.name && found.name) && firstName(typed.name) !== firstName(found.name);
}

/** Whether a sale became of another person: nothing that led to the one of before is left. */
export const isReplaced = (before: Contact, now: Contact) =>
  Boolean(before.whatsapp || before.email) &&
  !isSamePhone(before.whatsapp, now.whatsapp) &&
  !(before.email && before.email === now.email);

/** What may be used of a buyer: nothing while it can be of another person. */
export const sureOf = (buyer: Buyer | null) => (buyer && !buyer.held ? buyer : null);

/** Whether an order can be made with what is known. */
export const isWhole = ({ name, whatsapp, email }: Contact, { cpf, pickup, cep, street, number, district, city, state }: Buyer) =>
  [name, whatsapp, email, cpf, ...(pickup ? [] : [cep, street, number, district, city, state])].every(Boolean);

/** For whoever has the link. The CPF is not in it: the link is passed on. */
export function hintOf(buyer: Buyer | null): KnownBuyer | null {
  const sure = sureOf(buyer);
  if (!sure) return null;
  const { cpf, pickup, cep, street, number, complement, district, city, state, shippingId } = sure;
  const cpfHint = cpf ? `•••.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-••` : "";
  return { cpfHint, delivery: pickup ? "pickup" : "carrier", cep, street, number, complement, district, city, state, shippingId };
}

/** Keeps what is known of who buys, until an order is made of it. `completes` makes that order without a person. */
export async function keepBuyer(queries: Queries, saleId: string, buyer: Buyer | null, completes = false) {
  const kept = buyer && completes ? { ...buyer, until: new Date(Date.now() + triesForMs).toISOString() } : buyer;
  await queries.query(
    // The page that asked for the sale tries first.
    `UPDATE won_sales SET buyer = $2, complete_at = CASE WHEN $3 THEN now() + interval '30 seconds' END WHERE id = $1`,
    [saleId, kept && JSON.stringify(kept), completes],
  );
}
