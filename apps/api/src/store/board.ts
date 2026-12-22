import {
  type Board,
  type BoardCard,
  type BoardColumn,
  type BoardFilter,
  type BoardList,
  type BoardSale,
  boardColumns,
  boardFilters,
  type ListFilter,
  listFilters,
  mostCards,
  type RequestCard,
} from "@romantize/core";
import { Hono } from "hono";
import { failure } from "../failure.ts";
import type { StaffEnv } from "../staff/routes.ts";
import { stageOf } from "./orders.ts";
import { answer } from "./routes.ts";
import { readRequests } from "./sale-requests.ts";
import { isUuid } from "./sale.ts";
import type { Store } from "./store.ts";
import { foldedColumn, foldText } from "./folding.ts";
import { columnOf, needsLook, readOrderCards, waits } from "./team-orders.ts";
import { isAlone, isOnBoard, readSaleCards } from "./team-sales.ts";
import { countWaiting, moneyBack } from "./waiting.ts";

const pageSize = 30;

/** SQL: which orders each filter leaves. */
const orderFilters: Record<ListFilter, string> = {
  all: "true",
  problem: needsLook,
  site: "orders.sale_id IS NULL",
  crm: "orders.sale_id IS NOT NULL",
  pickup: "orders.pickup",
  todo: waits,
  done: `COALESCE(${stageOf} = 'delivered', false)`,
  canceled: "orders.status = 'canceled'",
  unpaid: "orders.status IN ('awaiting_payment', 'expired')",
};

/** SQL: which sales each filter leaves. Those with a problem are known only after looking at the candles of each. */
const saleFilters: Record<ListFilter, string> = {
  all: "true",
  problem: "lost_at IS NULL",
  site: "false",
  crm: "true",
  pickup: "false",
  todo: moneyBack,
  done: "false",
  canceled: "lost_at IS NOT NULL",
  unpaid: "lost_at IS NULL",
};

const withProblem = (show: ListFilter, sales: BoardSale[]) => (show === "problem" ? sales.filter(({ alert }) => alert) : sales);

/** The purchases that the CRM did not confirm, for a filter. They are no sale and no order yet. */
const ofFilter = (show: ListFilter, requests: RequestCard[]) =>
  ["all", "crm", "unpaid"].includes(show) ? requests : show === "problem" ? requests.filter(({ alert }) => alert) : [];

/** What needs a person first, and then the oldest. */
const byNeed = (a: BoardCard, b: BoardCard) =>
  Number(b.alert) - Number(a.alert) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Every purchase that is under way, in its column. */
export async function readBoard(store: Store, asked = ""): Promise<Board> {
  const { database } = store;
  const show: BoardFilter = boardFilters.find((filter) => filter === asked) ?? "all";
  const { rows } = await database.query<{ id: string; column: BoardColumn; count: number }>(
    `SELECT id, "column", count FROM (
       SELECT id, "column", count(*) OVER (PARTITION BY "column")::integer AS count,
         row_number() OVER (PARTITION BY "column" ORDER BY alert DESC, created_at, id) AS place
       FROM (SELECT id, created_at, ${columnOf} AS "column", ${needsLook} AS alert FROM orders WHERE ${orderFilters[show]}) AS placed
       WHERE "column" IS NOT NULL) AS ranked
     WHERE place <= $1`,
    [mostCards],
  );
  const orders = await readOrderCards(store, database, "WHERE id = ANY($1)", [rows.map(({ id }) => id)]);
  const sales = withProblem(show, await readSaleCards(store, database, `WHERE ${isOnBoard} AND ${saleFilters[show]}`, []));
  const { rows: looks } = await database.query<{ count: number }>(
    `SELECT count(*)::integer AS count FROM orders WHERE ${needsLook} AND ${columnOf} IS NOT NULL`,
  );
  const everySale = show === "all" ? sales : await readSaleCards(store, database, `WHERE ${isOnBoard}`, []);
  const everyRequest = await readRequests(store);
  const requests = ofFilter(show, everyRequest);
  const problems = (looks[0]?.count ?? 0) + withProblem("problem", everySale).length + ofFilter("problem", everyRequest).length;
  const cards: BoardCard[] = [...orders, ...sales];
  const counts = {} as Board["counts"];
  for (const column of boardColumns) {
    const ofSales = sales.filter((sale) => sale.column === column).length;
    counts[column] = (rows.find((row) => row.column === column)?.count ?? 0) + ofSales;
  }
  counts.customer += requests.length;
  const shown = boardColumns.flatMap((column) => cards.filter((card) => card.column === column).sort(byNeed).slice(0, mostCards));
  return { cards: shown, counts, problems, waiting: await countWaiting(database), requests, asks: store.crmSales !== null };
}

/** The digits of a text that can only be a telephone, or an empty text. */
const phoneIn = (text: string) => (/^[\d\s()+.-]+$/.test(text) && text.replace(/\D/g, "").length >= 4 ? text.replace(/\D/g, "") : "");

/**
 * Every order, and every sale that is not one yet, the newest first. The ones of a filter, or the ones of every
 * state that have the text `q`. `after` is the id of the last one already shown.
 */
export async function listPurchases(
  store: Store,
  { show: asked = "", q = "", after = "" }: { show?: string; q?: string; after?: string },
): Promise<BoardList> {
  const { database } = store;
  const text = foldText(q);
  const show: ListFilter = text ? "all" : (listFilters.find((filter) => filter === asked) ?? "all");
  let sales = saleFilters[show];
  const params: unknown[] = [isUuid(after) ? after : null, text, phoneIn(text), pageSize + 1];
  if (show === "problem") {
    const found = withProblem(show, await readSaleCards(store, database, `WHERE ${isAlone} AND ${sales}`, []));
    sales = "id = ANY($5)";
    params.push(found.map(({ id }) => id));
  }
  const has = `position($2 IN ${foldedColumn("name")}) > 0 OR position($2 IN lower(email)) > 0
    OR ($3 <> '' AND position($3 IN whatsapp) > 0)`;
  const { rows } = await database.query<{ id: string }>(
    `WITH found AS (
       SELECT id, created_at FROM orders
       WHERE ${orderFilters[show]} AND ($2 = '' OR number::text = ltrim($2, '#') OR ${has})
       UNION ALL
       SELECT id, created_at FROM won_sales
       WHERE ${isAlone} AND ${sales} AND ($2 = '' OR lower(external_id) = $2 OR ${has}))
     SELECT id FROM found
     WHERE $1::uuid IS NULL OR (created_at, id) < (SELECT created_at, id FROM (
       SELECT id, created_at FROM orders UNION ALL SELECT id, created_at FROM won_sales) AS every WHERE id = $1)
     ORDER BY created_at DESC, id DESC LIMIT $4`,
    params,
  );
  const ids = rows.slice(0, pageSize).map(({ id }) => id);
  const cards = [
    ...(await readOrderCards(store, database, "WHERE id = ANY($1)", [ids])),
    ...(await readSaleCards(store, database, "WHERE id = ANY($1)", [ids])),
  ];
  const isFound = ({ name, email, whatsapp }: RequestCard) =>
    foldText(name).includes(text) || email.includes(text) || (phoneIn(text) !== "" && whatsapp.includes(phoneIn(text)));
  const requests = isUuid(after) ? [] : ofFilter(show, await readRequests(store)).filter((card) => !text || isFound(card));
  return { requests, asks: store.crmSales !== null, cards: cards.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)), more: rows.length > pageSize };
}

/** The board and the list, for `/api/admin/board`, behind the panel's guard. */
export function boardRoutes(store: Store | null) {
  const routes = new Hono<StaffEnv>();
  if (!store) {
    routes.all("*", (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.get("/", (c) => answer(c, () => readBoard(store, c.req.query("show"))));
  routes.get("/waiting", (c) => answer(c, async () => ({ waiting: await countWaiting(store.database) })));
  routes.get("/list", (c) => answer(c, () => listPurchases(store, c.req.query())));
  return routes;
}
