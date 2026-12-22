import type { BoardSale, TeamSaleDetail } from "@romantize/core";
import { Hono } from "hono";
import { readLog } from "../admin/log.ts";
import type { Queries } from "../database.ts";
import { failure } from "../failure.ts";
import { jsonBody, type StaffEnv } from "../staff/routes.ts";
import { lastFailed, linkSent, readMessages } from "./messages.ts";
import { writeAboutSale } from "./writing.ts";
import { Refusal } from "./refusal.ts";
import { answer } from "./routes.ts";
import { isUuid } from "./sale.ts";
import { markReceived, markSaleReturned, problemOf, type Sale, saleCents, saleColumns, saleDays, saleLink, stateOf } from "./sales.ts";
import type { Store } from "./store.ts";
import { moneyBack } from "./waiting.ts";

/** SQL: whether a sale is seen by itself. One with an order that waits for payment, or that was paid, is that order. */
export const isAlone = `(won_sales.version > 0 AND order_id IS NULL AND NOT EXISTS (
  SELECT 1 FROM orders WHERE sale_id = won_sales.id AND status = 'awaiting_payment'))`;

/** For how many days a sale stays on the board after its link ended. */
const forgottenAfter = 7;

/** SQL: whether a sale is on the board. One whose money came waits for as long as it takes. */
export const isOnBoard = `(${isAlone} AND (${moneyBack} OR (lost_at IS NULL AND (received OR received_by_team_at IS NOT NULL
  OR agreed_at > now() - interval '${saleDays + forgottenAfter} days'))))`;

/** The sales that `chosen` selects, as SQL that comes after `FROM won_sales`. */
export async function readSaleCards(store: Store, queries: Queries, chosen: string, params: unknown[]): Promise<BoardSale[]> {
  const { rows } = await queries.query<Sale & { test: boolean; created_at: Date; on_board: boolean; link_sent: Date | null; email_failed: Date | null }>(
    `SELECT ${saleColumns}, test, created_at, ${isOnBoard} AS on_board, ${linkSent} AS link_sent, ${lastFailed("sale_id = won_sales.id")} AS email_failed,
       (SELECT json_build_object('id', id, 'number', number, 'key', access_key) FROM orders
        WHERE id = won_sales.order_id
          OR (won_sales.order_id IS NULL AND sale_id = won_sales.id AND status = 'awaiting_payment')) AS "order"
     FROM won_sales ${chosen}`,
    params,
  );
  const cards: BoardSale[] = [];
  for (const sale of rows) {
    const problem = await problemOf(store, queries, sale);
    const until = new Date(sale.agreed_at);
    until.setUTCDate(until.getUTCDate() + saleDays);
    cards.push({
      kind: "sale",
      column: sale.on_board ? (sale.lost ? "canceling" : "customer") : null,
      alert: problem === "sold_out" || problem === "not_for_sale",
      id: sale.id,
      externalId: sale.external_id,
      test: sale.test,
      createdAt: sale.created_at.toISOString(),
      state: stateOf(sale),
      pending: sale.next !== null,
      link: saleLink(store, sale),
      linkUntil: until.toISOString(),
      order: sale.order?.number ?? null,
      received: sale.received,
      itemsCents: saleCents(sale),
      discountCents: sale.discount_cents,
      shippingCents: sale.shipping_cents,
      problem,
      name: sale.name,
      whatsapp: sale.whatsapp,
      email: sale.email,
      items: sale.items,
      erased: sale.erased,
      linkSentAt: sale.link_sent?.toISOString() ?? null,
      emailFailedAt: sale.email_failed?.toISOString() ?? null,
    });
  }
  return cards;
}

async function readTeamSale(store: Store, id: string): Promise<TeamSaleDetail> {
  const { database } = store;
  const [card] = isUuid(id) ? await readSaleCards(store, database, "WHERE version > 0 AND id = $1", [id]) : [];
  if (!card) throw new Refusal("not_found");
  return {
    card,
    history: await readLog(database, 100, { area: "sale", subject: card.externalId }),
    messages: await readMessages(database, { saleId: card.id }),
  };
}

/** The won sales for the team, for `/api/admin/sales`, behind the panel's guard. */
export function teamSaleRoutes(store: Store | null) {
  const routes = new Hono<StaffEnv>();
  if (!store) {
    routes.all("*", (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.get("/:id", (c) => answer(c, () => readTeamSale(store, c.req.param("id"))));
  const steps = { received: markReceived, returned: markSaleReturned, messages: writeAboutSale };
  for (const [name, work] of Object.entries(steps)) {
    routes.post(`/:id/${name}`, async (c) => {
      const body = await jsonBody(c);
      return answer(c, async () => {
        const id = c.req.param("id");
        await work(store, c.get("staff"), id, body);
        return readTeamSale(store, id);
      });
    });
  }
  return routes;
}
