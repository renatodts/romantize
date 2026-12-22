import { type AskedSale, type FieldProblem, type RequestCard, type SaleRequest, type SaleRequestKind, saleTotal } from "@romantize/core";
import type { Queries } from "../database.ts";
import { readMessage } from "../integration/messages.ts";
import { type Buyer, keepBuyer, isWhole } from "./buyers.ts";
import type { Writer } from "./crm-messages.ts";
import { codeOf } from "./outside.ts";
import { completeSale } from "./purchase.ts";
import { Refusal } from "./refusal.ts";
import { emptied, noteLoss, refuseWaiting, type SaleAsked } from "./request-ends.ts";
import { isUuid } from "./sale.ts";
import { askedOf, checkTotal, hashOf, mayEdit, priceItems, readSaleForm } from "./sale-form.ts";
import { lockSale, type Sale, stateOf, takeSale, WrongField } from "./sales.ts";
import type { CrmAnswer, Store } from "./store.ts";

/** For how long the CRM is asked again. The same as for the orders. */
const asksFor = "interval '3 days'";
/** For how long `sale.lost` is waited for. */
const leavesIn = "interval '1 hour'";

interface Row {
  id: string;
  kind: SaleRequestKind;
  sale_id: string | null;
  user_id: string;
  state: SaleRequest["state"] | "done";
  in_doubt: boolean;
  form_hash: string;
  request: object;
  problem: string;
  said: string;
  created_at: Date;
}

const columns = "id, kind, sale_id, user_id, state, in_doubt, form_hash, request, problem, said, created_at";

const find = async (queries: Queries, id: string, lock = "") =>
  (await queries.query<Row>(`SELECT ${columns} FROM sale_requests WHERE id = $1 ${lock}`, [id])).rows[0];

const states: Record<Row["state"], AskedSale["state"]> = { asking: "waiting", told: "done", refused: "refused", done: "done" };

const answerOf = ({ id, state, sale_id: sale, problem, said }: Row): AskedSale => ({
  state: states[state],
  kept: state === "refused",
  id,
  sale,
  problem,
  said,
});

/** What is known about a request that was already sent. Refuses its id with something else in the form. */
async function sameRequest(queries: Queries, id: string, hash: string) {
  const row = await find(queries, id);
  if (row && row.form_hash !== hash) throw new Refusal("request_reused");
  return row;
}

interface New {
  id: string;
  kind: SaleRequestKind;
  sale: string | null;
  hash: string;
  request: object;
  agreed: object | null;
  buyer: Buyer | null;
}

/** Records a request before it leaves. False when the same one was recorded meanwhile. */
async function record(queries: Queries, { test }: Store, author: Writer, { id, kind, sale, hash, request, agreed, buyer }: New) {
  const { rows } = await queries.query(
    // The first try is by whoever clicked. If it stops half way, the job asks from what is recorded here.
    `INSERT INTO sale_requests (id, kind, sale_id, user_id, test, form_hash, request, agreed, buyer, next_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '30 seconds') ON CONFLICT (id) DO NOTHING RETURNING 1`,
    [id, kind, sale, author.id, test, hash, JSON.stringify(request), agreed && JSON.stringify(agreed), buyer && JSON.stringify(buyer)],
  );
  return rows.length > 0;
}

/** Asks for one that was just recorded, or says how the same one already is. */
async function begin(store: Store, isRecorded: boolean, id: string, hash: string, keeps = false) {
  if (isRecorded) return ask(store, id, keeps);
  const row = await sameRequest(store.database, id, hash);
  // The first one was refused, and forgotten, while this one waited.
  if (!row) throw new Refusal("not_now");
  return answerOf(row);
}

/** Somebody makes a purchase in the panel. The CRM owns it, so it is asked for there. */
export async function createSale(store: Store, author: Writer, body: Record<string, unknown>): Promise<AskedSale> {
  if (!store.crmSales) throw new Refusal("not_now");
  const typed = readSaleForm(body);
  const { id, buyer, received } = typed;
  const hash = hashOf("create", typed);
  const same = await sameRequest(store.database, id, hash);
  if (same) return answerOf(same);
  const items = await priceItems(store, store.database, typed.items, [], received ? "paid" : "new");
  checkTotal(typed, items, body.totalCents);
  const request = await askedOf(store, store.database, author, typed, items, null);
  // The one it corrects goes with it, so a refusal of this one stays in its place.
  const corrects = typeof body.replaces === "string";
  const isRecorded = await store.database.transaction(async (queries) => {
    if (corrects) await takePlace(queries, String(body.replaces));
    return record(queries, store, author, { id, kind: "create", sale: null, hash, request, agreed: items, buyer });
  });
  return begin(store, isRecorded, id, hash, corrects);
}

/** Lets go of a refused request that another one corrects. Never of one that may have been done. */
async function takePlace(queries: Queries, id: string) {
  const old = isUuid(id) ? await find(queries, id, "FOR UPDATE") : undefined;
  if (old?.kind !== "create" || old.state !== "refused" || old.in_doubt) throw new Refusal("not_now");
  await queries.query("DELETE FROM sale_requests WHERE id = $1", [id]);
}

/** The sale that something is asked about, locked. Refuses it while something else has no end. */
async function lockAsking(store: Store, queries: Queries, id: string) {
  const sale = isUuid(id) ? await lockSale(store, queries, "id", id) : null;
  if (!sale || sale.version === 0) throw new Refusal("not_found");
  await refuseWaiting(queries, id);
  return sale;
}

/** What was refused before is forgotten once somebody asks for something else. */
const forgetRefused = (queries: Queries, saleId: string) =>
  queries.query("DELETE FROM sale_requests WHERE sale_id = $1 AND state = 'refused'", [saleId]);

/** Somebody changes a sale that waits for its customer. */
export async function changeSale(store: Store, author: Writer, saleId: string, body: Record<string, unknown>): Promise<AskedSale> {
  if (!store.crmSales) throw new Refusal("not_now");
  const { version, totalCents } = body;
  const typed = readSaleForm({ ...body, received: false });
  if (typeof version !== "number" || !Number.isSafeInteger(version)) throw new Refusal("invalid", { version: "invalid" });
  const { id, buyer } = typed;
  const hash = hashOf("change", saleId, version, typed);
  const same = await sameRequest(store.database, id, hash);
  if (same) return answerOf(same);
  const isRecorded = await store.database.transaction(async (queries) => {
    const sale = await lockAsking(store, queries, saleId);
    if (!mayEdit(sale)) throw new Refusal("not_now");
    if (version > sale.version) throw new Refusal("invalid", { version: "invalid" });
    // Only the CRM corrects what it already has of somebody.
    const contact = {
      name: sale.name || typed.contact.name,
      whatsapp: sale.whatsapp || typed.contact.whatsapp,
      email: sale.email || typed.contact.email,
    };
    const items = await priceItems(store, queries, typed.items, sale.over ? [] : sale.items, "change");
    checkTotal(typed, items, totalCents);
    const request = await askedOf(store, queries, author, { ...typed, contact, contactId: sale.contact_id }, items, {
      id: sale.external_id,
      version,
    });
    await forgetRefused(queries, saleId);
    return record(queries, store, author, { id, kind: "change", sale: saleId, hash, request, agreed: items, buyer });
  });
  return begin(store, isRecorded, id, hash);
}

/** The customer gave up. The CRM marks the sale as lost, and tells it as any other. */
export async function loseSale(store: Store, author: Writer, saleId: string, body: Record<string, unknown>): Promise<AskedSale> {
  if (!store.crmSales) throw new Refusal("not_now");
  const id = typeof body.id === "string" ? body.id.toLowerCase() : "";
  if (!isUuid(id)) throw new Refusal("invalid", { id: "invalid" });
  const hash = hashOf("lose", saleId);
  const same = await sameRequest(store.database, id, hash);
  if (same) return answerOf(same);
  const isRecorded = await store.database.transaction(async (queries) => {
    const sale = await lockAsking(store, queries, saleId);
    if (stateOf(sale) !== "waiting" || sale.erased) throw new Refusal("not_now");
    const request = { requestId: id, saleId: sale.external_id, requestedBy: author.name, requestedById: author.id.slice(0, 100) };
    await forgetRefused(queries, saleId);
    return record(queries, store, author, { id, kind: "lose", sale: saleId, hash, request, agreed: null, buyer: null });
  });
  return begin(store, isRecorded, id, hash);
}

type Ending =
  | { is: "done" }
  /** `isSure`: this try did nothing there. */
  | { is: "silent"; isSure: boolean; problem?: string }
  /** `always`: also when a try before may have done it. */
  | { is: "refused"; always: boolean; problem: string; said?: string };

const text = (value: unknown) => (typeof value === "string" ? value.replaceAll("\0", "").trim().slice(0, 300) : "");

/** What a 200 lacks, for "Integração" and for the page. */
const lacks = (kind: SaleRequestKind) => (body: CrmAnswer["body"]) =>
  (kind === "lose" ? body?.applied === true : typeof body?.sale === "object" && body.sale !== null) ? "" : "not_ready";

/** Reads an answer, and takes the sale that it brings. */
async function readAnswer(store: Store, { id, kind }: Row, { status, body }: CrmAnswer): Promise<Ending> {
  if (status === 200) {
    if (lacks(kind)(body)) return { is: "refused", always: false, problem: "not_ready" };
    if (kind === "lose") return { is: "done" };
    try {
      const message = readMessage({ type: "sale.won", data: body?.sale });
      if (message.type !== "sale.won") throw new WrongField("sale");
      await takeSale(store, message.data, id);
      return { is: "done" };
    } catch (error) {
      // Its person asked to be erased meanwhile.
      if (error instanceof Refusal) return { is: "done" };
      if (!(error instanceof WrongField)) throw error;
      return { is: "silent", isSure: false, problem: "unreadable" };
    }
  }
  if (status === 422) return { is: "refused", always: true, problem: codeOf(body?.error) || "refused", said: text(body?.message) };
  if (status === 429 || status === 503) return { is: "silent", isSure: true, problem: codeOf(body?.error) || (status === 429 ? "busy" : "unavailable") };
  if (status === 0 || status >= 500) return { is: "silent", isSure: false };
  return { is: "refused", always: false, problem: `status_${status}` };
}

/**
 * Asks the CRM once, outside any transaction, and records what it says. `doubted`: a try before had no answer, so only
 * the sale itself, or a refusal of the request, says something. `keeps`: a refused one stays for the team to look. One of a form that is
 * still open does not.
 */
async function ask(store: Store, id: string, keeps = true, doubted = false): Promise<AskedSale> {
  const { database, crmSales } = store;
  const row = await find(database, id);
  if (row?.state !== "asking" || !crmSales) return row ? answerOf(row) : gone(id);
  const { kind, request, created_at: at } = row;
  const answer = await crmSales.ask({ type: kind === "lose" ? "sale.loss_requested" : "sale.requested", id, at, data: request, wrong: lacks(kind) });
  const ending = await readAnswer(store, row, answer);
  const { problem = "" } = ending.is === "done" ? {} : ending;
  if (ending.is === "refused" && (ending.always || !doubted)) {
    const { said = "" } = ending;
    // `sale.won` may have come first, and then it was done after all.
    const { rows } = await database.query<Row>(
      !keeps
        ? `DELETE FROM sale_requests WHERE id = $1 AND state = 'asking' RETURNING ${columns}`
        : `UPDATE sale_requests SET state = 'refused', in_doubt = false, problem = $2, said = $3, next_at = NULL
           WHERE id = $1 AND state = 'asking' RETURNING ${columns}`,
      keeps ? [id, problem, said] : [id],
    );
    if (rows[0]) return { ...answerOf(rows[0]), state: "refused", kept: keeps, problem, said };
  } else if (ending.is === "done" && kind === "lose") {
    await finishTold(store, row);
  } else if (ending.is === "done") {
    // It was finished with the sale, unless that one is of somebody who was erased.
    await database.query(`UPDATE sale_requests SET ${emptied} WHERE id = $1 AND state = 'asking'`, [id]);
  } else {
    const isSure = ending.is === "silent" && ending.isSure && !doubted;
    await database.query("UPDATE sale_requests SET in_doubt = $2, problem = $3 WHERE id = $1 AND state = 'asking'", [id, !isSure, problem]);
  }
  const now = await find(database, id);
  return now ? answerOf(now) : gone(id);
}

/** Somebody let it go, or its person was erased. */
const gone = (id: string): AskedSale => ({ state: "done", kept: false, id, sale: null, problem: "", said: "" });

/** The CRM gave the sale up. It leaves the board with `sale.lost`, which may already be here. */
async function finishTold({ database }: Store, { id, sale_id: saleId, user_id: userId }: Row) {
  await database.transaction(async (queries) => {
    const { rows: sales } = await queries.query<{ external_id: string }>("SELECT external_id FROM won_sales WHERE id = $1 FOR UPDATE", [saleId]);
    const { rows } = await queries.query(
      `UPDATE sale_requests SET state = 'told', in_doubt = false, problem = '', said = '', next_at = now() + ${leavesIn}
       WHERE id = $1 AND state = 'asking' RETURNING 1`,
      [id],
    );
    if (rows[0] && sales[0]) await noteLoss(queries, { id: userId }, sales[0].external_id);
  });
}

const mostInARound = 20;

/**
 * Asks again for what has no end: 30 seconds after the click, 1, 2, 4... minutes, up to an hour, for 3 days. False when
 * the CRM was silent.
 */
export async function askSalesAgain(store: Store, until: number) {
  const { database, crmSales, test } = store;
  await database.query(`UPDATE sale_requests SET ${emptied} WHERE state = 'told' AND next_at <= now()`);
  if (!crmSales) return true;
  await database.query(
    `UPDATE sale_requests SET state = 'refused', problem = 'no_answer', next_at = NULL
     WHERE state = 'asking' AND next_at <= now() AND created_at < now() - ${asksFor}`,
  );
  for (let count = 0; count < mostInARound && Date.now() < until; count++) {
    const { rows } = await database.query<{ id: string; doubted: boolean }>(
      `WITH due AS (SELECT id, in_doubt FROM sale_requests WHERE state = 'asking' AND next_at <= now() AND test = $1
         ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       UPDATE sale_requests SET attempts = attempts + 1, in_doubt = true,
         next_at = now() + least(3600, 30 * power(2, attempts + 1)) * interval '1 second'
       FROM due WHERE sale_requests.id = due.id RETURNING sale_requests.id, due.in_doubt AS doubted`,
      [test],
    );
    const due = rows[0];
    if (!due) return true;
    if (await isOvertaken(store, due.id)) continue;
    await ask(store, due.id, true, due.doubted);
    const after = await find(database, due.id);
    if (after?.state === "asking") return false;
  }
  return true;
}

/** Ends, without asking, what no longer fits: the customer is paying, or the sale was given up. */
async function isOvertaken({ database }: Store, id: string) {
  const { rows } = await database.query(
    `UPDATE sale_requests SET state = CASE WHEN lost THEN 'done' ELSE 'refused' END, problem = CASE WHEN lost THEN '' ELSE 'ordered' END, said = '', next_at = NULL
     FROM (SELECT won_sales.id AS sale, lost_at IS NOT NULL AS lost, order_id IS NOT NULL
             OR EXISTS (SELECT 1 FROM orders WHERE sale_id = won_sales.id AND status = 'awaiting_payment') AS ordered FROM won_sales) AS now
     WHERE sale_requests.id = $1 AND sale_requests.sale_id = now.sale AND state = 'asking' AND (lost OR ordered) RETURNING 1`,
    [id],
  );
  await database.query(`UPDATE sale_requests SET ${emptied} WHERE id = $1 AND state = 'done'`, [id]);
  return rows.length > 0;
}

/** Somebody asks again, with the same id, for one that had no answer for days. */
export async function retryRequest(store: Store, id: string): Promise<AskedSale> {
  if (!store.crmSales) throw new Refusal("not_now");
  const row = isUuid(id) ? await find(store.database, id) : undefined;
  if (!row) throw new Refusal("not_found");
  const { rows } = await store.database.query(
    `UPDATE sale_requests SET state = 'asking', problem = '', said = '', next_at = now() + interval '30 seconds'
     WHERE id = $1 AND state = 'refused' AND in_doubt AND test = $2 RETURNING 1`,
    [id, store.test],
  );
  if (!rows[0]) return answerOf((await find(store.database, id)) ?? row);
  if (await isOvertaken(store, id)) return answerOf((await find(store.database, id)) ?? row);
  return ask(store, id, true, true);
}

/**
 * Lets a request go. A new purchase that may exist in the CRM stays while it is asked for, or somebody would make it
 * again. It can go once nobody asks any more, and the page says to look in the CRM first.
 */
export async function forgetRequest({ database, crmSales }: Store, id: string) {
  const { rows } = isUuid(id)
    ? await database.query(
        `DELETE FROM sale_requests WHERE id = $1 AND (state = 'refused' OR (state = 'asking' AND (kind <> 'create' OR NOT in_doubt OR $2))) RETURNING 1`,
        [id, crmSales === null],
      )
    : { rows: [] };
  if (rows[0]) return {};
  throw new Refusal(isUuid(id) && (await find(database, id)) ? "not_now" : "not_found");
}

/** Somebody says whether the contact that the CRM has in a sale is who was typed. */
export async function tellSame(store: Store, _: Writer, id: string, { same }: Record<string, unknown>) {
  if (typeof same !== "boolean") throw new Refusal("invalid", { same: "invalid" as FieldProblem });
  const completes = await store.database.transaction(async (queries) => {
    const sale = isUuid(id) ? await lockSale(store, queries, "id", id) : null;
    if (!sale) throw new Refusal("not_found");
    if (!sale.buyer?.held) throw new Refusal("not_now");
    const { held: _held, ...buyer } = sale.buyer;
    const isReady = same && sale.received && !sale.received_by_team && stateOf(sale) === "waiting" && isWhole(sale, buyer);
    await keepBuyer(queries, sale.id, same ? buyer : null, isReady);
    return isReady;
  });
  // Without an answer of the carriers the job goes on.
  if (completes) await completeSale(store, id).catch(() => undefined);
}

/** What only the store knows of somebody goes when it is of no more use, and so does what was asked long ago. */
export async function forgetBuyers({ database }: Store) {
  await database.query("DELETE FROM sale_requests WHERE state = 'done' AND created_at < now() - interval '30 days'");
  await database.query("UPDATE sale_requests SET buyer = NULL WHERE buyer IS NOT NULL AND created_at < now() - interval '60 days'");
  await database.query(
    `UPDATE won_sales SET buyer = NULL, complete_at = NULL WHERE buyer IS NOT NULL
       AND (lost_at < now() - interval '30 days' OR agreed_at < now() - interval '60 days')`,
  );
}

/** SQL: what was asked about a sale and has no end, or was refused, as `SaleRequest`. */
export const requestJson = `json_build_object('id', sale_requests.id, 'kind', kind, 'state', state, 'inDoubt', in_doubt,
  'problem', problem, 'said', said, 'by', (SELECT "name" FROM "user" WHERE "user"."id" = user_id),
  'createdAt', to_char(sale_requests.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`;

/** The purchases that the CRM did not confirm yet, the newest first. */
export async function readRequests({ database }: Store): Promise<RequestCard[]> {
  const { rows } = await database.query<{ id: string; test: boolean; asked: SaleAsked; agreed: RequestCard["items"]; summary: SaleRequest }>(
    `SELECT id, test, request AS asked, agreed, ${requestJson} AS summary FROM sale_requests
     WHERE kind = 'create' AND state IN ('asking', 'refused') ORDER BY created_at DESC, id LIMIT 200`,
  );
  return rows.map(({ id, test, asked, agreed, summary }) => ({
    kind: "request",
    column: "customer",
    alert: summary.state === "refused",
    id,
    test,
    createdAt: summary.createdAt,
    name: asked.contact.name ?? "",
    whatsapp: asked.contact.whatsapp ?? "",
    email: asked.contact.email ?? "",
    items: agreed,
    itemsCents: saleTotal(agreed, 0, null),
    discountCents: asked.discountCents,
    shippingCents: asked.shippingCents,
    received: asked.received,
    request: summary,
  }));
}
