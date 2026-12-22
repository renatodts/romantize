import type { AgreedItem, SaleRequestKind } from "@romantize/core";
import { writeLog } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { type Buyer, type Contact, isOther, isWhole, keepBuyer } from "./buyers.ts";
import { Refusal } from "./refusal.ts";

/** What superbaileys is asked to make or change, exactly as it goes. */
export interface SaleAsked {
  requestId: string;
  saleId: string | null;
  saleVersion: number | null;
  contact: { id: string | null; name: string | null; whatsapp: string | null; email: string | null };
  items: { variantId: string; quantity: number }[];
  discountCents: number;
  shippingCents: number | null;
  received: boolean;
  receivedCents: number | null;
  requestedBy: string;
  requestedById: string;
}

export interface OpenRequest {
  id: string;
  kind: SaleRequestKind;
  user_id: string;
  request: SaleAsked;
  agreed: AgreedItem[];
  buyer: Buyer;
}

/** SQL: what goes from a request once it is done. Its row stays, so that a repeated click finds it. */
export const emptied = "state = 'done', request = NULL, agreed = NULL, buyer = NULL, problem = '', said = '', next_at = NULL";

/** Locks the request that a version of a sale answers. Call it with the sale locked, as everyone who locks both does. */
export async function lockAsked(queries: Queries, requestId: string | null): Promise<OpenRequest | null> {
  if (!requestId) return null;
  const { rows } = await queries.query<OpenRequest>(
    `SELECT id, kind, user_id, request, agreed, buyer FROM sale_requests
     WHERE id = $1 AND kind <> 'lose' AND state IN ('asking', 'refused') FOR UPDATE`,
    [requestId],
  );
  return rows[0] ?? null;
}

interface Won {
  id: string;
  external_id: string;
  /** Its customer asked to be erased. */
  erased: boolean;
  order_id: string | null;
}

/** The sale came as it was asked for, by the answer or by the queue. Moves what the CRM does not know to it. */
export async function finishAsked(queries: Queries, sale: Won, asked: OpenRequest, won: { contact: Contact; received: boolean }) {
  const { id, kind, user_id: userId, request, buyer } = asked;
  if (!sale.erased && !sale.order_id) {
    const { name, whatsapp, email } = request.contact;
    const typed = { name: name ?? "", whatsapp: whatsapp ?? "", email: email ?? "" };
    const other = isOther(typed, won.contact);
    const completes = kind === "create" && request.received && won.received && !other && isWhole(won.contact, buyer);
    await keepBuyer(queries, sale.id, other ? { ...buyer, held: typed } : buyer, completes);
  }
  await writeLog(queries, { id: userId }, "sale", sale.external_id, [
    { field: kind === "create" ? "created" : "edited", from: false, to: true },
  ]);
  await queries.query(`UPDATE sale_requests SET ${emptied}, sale_id = $2 WHERE id = $1`, [id, sale.id]);
}

/** The CRM gave the sale up. Nothing else that was asked about it matters any more. */
export async function finishLost(queries: Queries, sale: Pick<Won, "id" | "external_id">) {
  const { rows } = await queries.query<{ user_id: string }>(
    "SELECT user_id FROM sale_requests WHERE sale_id = $1 AND kind = 'lose' AND state = 'asking' FOR UPDATE",
    [sale.id],
  );
  if (rows[0]) await noteLoss(queries, { id: rows[0].user_id }, sale.external_id);
  await queries.query(`UPDATE sale_requests SET ${emptied} WHERE sale_id = $1 AND state <> 'done'`, [sale.id]);
}

export const noteLoss = (queries: Queries, author: { id: string }, externalId: string) =>
  writeLog(queries, author, "sale", externalId, [{ field: "givenUp", from: false, to: true }]);

/** How giving a sale up is, while the CRM did not end it. */
export async function lossOf(queries: Queries, saleId: string) {
  const { rows } = await queries.query<{ state: "asking" | "told" }>(
    "SELECT state FROM sale_requests WHERE sale_id = $1 AND kind = 'lose' AND state IN ('asking', 'told')",
    [saleId],
  );
  return rows[0]?.state ?? null;
}

/** An order paid the sale. What was asked before is of no more use, and an answer that is still to come finds no private data. */
export async function forgetAsked(queries: Queries, saleId: string) {
  await queries.query("UPDATE sale_requests SET buyer = NULL WHERE sale_id = $1", [saleId]);
  await queries.query(`UPDATE sale_requests SET ${emptied} WHERE sale_id = $1 AND state = 'refused'`, [saleId]);
}

/** A newer version of a sale came. One given up is won again, and one that waits to be is no longer what somebody gave up. */
export async function endLoss(queries: Queries, saleId: string, changed: boolean) {
  await queries.query(`UPDATE sale_requests SET ${emptied} WHERE sale_id = $1 AND kind = 'lose' AND state = 'told'`, [saleId]);
  if (!changed) return;
  await queries.query(
    `UPDATE sale_requests SET state = 'refused', in_doubt = false, problem = 'sale_changed', said = '', next_at = NULL
     WHERE sale_id = $1 AND kind = 'lose' AND state = 'asking'`,
    [saleId],
  );
}

/** Refuses what cannot be done while the CRM did not answer something about the same sale. */
export async function refuseWaiting(queries: Queries, saleId: string) {
  const { rows } = await queries.query("SELECT 1 FROM sale_requests WHERE sale_id = $1 AND state IN ('asking', 'told')", [saleId]);
  if (rows[0]) throw new Refusal("crm_waiting");
}
