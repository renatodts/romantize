import { randomUUID } from "node:crypto";
import type { IntegrationMessage, IntegrationStatus } from "@romantize/core";
import { Hono } from "hono";
import { failure } from "../failure.ts";
import type { StaffEnv } from "../staff/routes.ts";
import { Refusal } from "../store/refusal.ts";
import { answer } from "../store/routes.ts";
import type { Store } from "../store/store.ts";
import { listContacts } from "./contacts.ts";
import { takeMessage } from "./inbox.ts";
import { retryOrders } from "./outbox.ts";
import { retryTeam } from "./team.ts";
import { listForSale } from "./products.ts";
import type { Integration } from "./settings.ts";

/** What the team follows of the integration, for `/api/admin`, behind the panel's guard. */
export function teamIntegrationRoutes(store: Store | null, integration: Integration | null) {
  const routes = new Hono<StaffEnv>();
  if (!store || !integration) {
    for (const path of ["/integration", "/integration/*", "/contacts"]) routes.all(path, (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.get("/contacts", (c) => answer(c, () => listContacts(store.database, c.req.query())));
  routes.get("/integration", (c) => answer(c, () => readStatus(store, integration)));
  routes.post("/integration/retry", (c) =>
    answer(c, async () => {
      await retryOrders(store);
      await retryTeam(store);
      return readStatus(store, integration);
    }),
  );
  routes.post("/integration/simulate", (c) =>
    answer(c, async () => {
      if (!store.test) throw new Refusal("not_found");
      await simulateSale(store);
      return readStatus(store, integration);
    }),
  );
  return routes;
}

export async function readStatus({ database, test, crm, crmSales }: Store, { receiveKey, readKey, send, feed }: Integration): Promise<IntegrationStatus> {
  const { rows } = await database.query<{
    last_in: Date | null;
    last_out: Date | null;
    last_read: Date | null;
    problem: string;
    waiting: number;
    stopped: number;
    contacts: number;
  }>(
    `SELECT (SELECT max(at) FROM integration_messages WHERE direction = 'in') AS last_in,
       (SELECT max(at) FROM integration_messages WHERE direction = 'out' AND type = 'order.changed' AND result IN ('sent', 'simulated')) AS last_out,
       (SELECT feed_read_at FROM integration_state) AS last_read,
       COALESCE((SELECT feed_problem FROM integration_state), '') AS problem,
       (SELECT count(*)::integer FROM (SELECT order_id, max(version) AS version FROM order_changes GROUP BY order_id) AS latest
          LEFT JOIN order_sends USING (order_id)
          WHERE (accepted IS NULL OR accepted < latest.version OR (simulated AND $1)) AND stopped_at IS NULL) AS waiting,
       (SELECT count(*)::integer FROM order_sends WHERE stopped_at IS NOT NULL) AS stopped,
       (SELECT count(*)::integer FROM contacts WHERE deleted_at IS NULL AND erased_at IS NULL) AS contacts`,
    [send !== null],
  );
  const stopped = await database.query<IntegrationStatus["stopped"][number]>(
    `SELECT number, problem FROM order_sends JOIN orders ON orders.id = order_id
     WHERE stopped_at IS NOT NULL ORDER BY stopped_at, number LIMIT 20`,
  );
  const messages = await database.query<Omit<IntegrationMessage, "at"> & { at: Date }>(
    `SELECT at, direction, type, subject, version::float8 AS version, result, problem
     FROM integration_messages ORDER BY id DESC LIMIT 50`,
  );
  const row = rows[0];
  return {
    test,
    receives: receiveKey !== null,
    isRead: readKey !== null,
    sends: send ? "on" : test ? "simulated" : "off",
    feeds: feed !== null,
    writes: crm !== null,
    asks: crmSales !== null,
    lastIn: row?.last_in?.toISOString() ?? null,
    lastOut: row?.last_out?.toISOString() ?? null,
    lastRead: row?.last_read?.toISOString() ?? null,
    readProblem: feed ? (row?.problem ?? "") : "",
    waiting: row?.waiting ?? 0,
    stopped: stopped.rows,
    stoppedCount: row?.stopped ?? 0,
    contacts: row?.contacts ?? 0,
    messages: messages.rows.map((message) => ({ ...message, at: message.at.toISOString() })),
  };
}

/** A sale as superbaileys would send, to try the rest without it. */
async function simulateSale(store: Store) {
  const { products } = await listForSale(store);
  const candle = products.find(({ status }) => status === "open");
  if (!candle) throw new Refusal("not_for_sale");
  const id = randomUUID().slice(0, 8);
  const contact = { id: `simulado-${id}`, name: "Cliente de exemplo", whatsapp: "5548999990000", email: null };
  const came = { direction: "in" as const, id: `simulado-${id}` };
  await takeMessage(store, { type: "contact.changed", data: { ...contact, version: 1 } }, came);
  const data = { id: `simulada-${id}`, version: 1, contact, items: [{ variantId: candle.variantId, quantity: 1 }], discountCents: 0 };
  await takeMessage(store, { type: "sale.won", data }, came);
}
