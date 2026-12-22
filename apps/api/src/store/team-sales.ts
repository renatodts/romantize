import { type SaleView, saleViews, type TeamSale, type TeamSales } from "@romantize/core";
import { Hono } from "hono";
import type { Queries } from "../database.ts";
import { failure } from "../failure.ts";
import type { StaffEnv } from "../staff/routes.ts";
import { answer } from "./routes.ts";
import { markReceived, markSaleReturned, problemOf, type Sale, saleCents, saleColumns, saleLink, stateOf } from "./sales.ts";
import type { Store } from "./store.ts";

const pageSize = 100;

const moneyBack = "(lost_at IS NOT NULL AND order_id IS NULL AND (received OR received_by_team_at IS NOT NULL))";
const views: Record<SaleView, string> = {
  open: `((order_id IS NULL AND lost_at IS NULL) OR ${moneyBack})`,
  ordered: "order_id IS NOT NULL",
  lost: `(order_id IS NULL AND lost_at IS NOT NULL AND NOT ${moneyBack})`,
};

/** The sales as they are, or only one. A version that waits for a payment is applied by whoever asks for the sale next. */
async function readTeamSales(store: Store, queries: Queries, view: string, id: string | null = null): Promise<TeamSale[]> {
  const { rows } = await queries.query<Sale & { test: boolean; created_at: Date }>(
    `SELECT ${saleColumns}, test, created_at,
       (SELECT json_build_object('id', id, 'number', number, 'key', access_key) FROM orders
        WHERE id = won_sales.order_id
          OR (won_sales.order_id IS NULL AND sale_id = won_sales.id AND status = 'awaiting_payment')) AS "order"
     FROM won_sales WHERE version > 0 AND ${view} AND ($1::uuid IS NULL OR id = $1)
     ORDER BY created_at DESC, id LIMIT $2`,
    [id, pageSize + 1],
  );
  const sales: TeamSale[] = [];
  for (const sale of rows) {
    sales.push({
      id: sale.id,
      externalId: sale.external_id,
      test: sale.test,
      createdAt: sale.created_at.toISOString(),
      state: stateOf(sale),
      pending: sale.next !== null,
      link: saleLink(store, sale),
      order: sale.order?.number ?? null,
      received: sale.received,
      itemsCents: saleCents(sale),
      discountCents: sale.discount_cents,
      shippingCents: sale.shipping_cents,
      problem: await problemOf(store, queries, sale),
      name: sale.name,
      whatsapp: sale.whatsapp,
      items: sale.items,
      erased: sale.erased,
    });
  }
  return sales;
}

export async function listTeamSales(store: Store, show = ""): Promise<TeamSales> {
  const view = views[saleViews.find((option) => option === show) ?? "open"];
  const sales = await readTeamSales(store, store.database, view);
  return { sales: sales.slice(0, pageSize), more: sales.length > pageSize };
}

/** The won sales for the team, for `/api/admin/sales`, behind the panel's guard. */
export function teamSaleRoutes(store: Store | null) {
  const routes = new Hono<StaffEnv>();
  if (!store) {
    routes.all("*", (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.get("/", (c) => answer(c, () => listTeamSales(store, c.req.query("show"))));
  for (const [name, work] of Object.entries({ received: markReceived, returned: markSaleReturned })) {
    routes.post(`/:id/${name}`, (c) =>
      answer(c, async () => {
        const id = c.req.param("id");
        await work(store, c.get("staff"), id);
        const [sale] = await readTeamSales(store, store.database, "true", id);
        return sale ?? {};
      }),
    );
  }
  return routes;
}
