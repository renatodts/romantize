import { askAgain } from "../store/crm-messages.ts";
import { completeSales } from "../store/purchase.ts";
import { askSalesAgain, forgetBuyers } from "../store/sale-requests.ts";
import { settleSales } from "../store/sales.ts";
import type { Store } from "../store/store.ts";
import { readFeed } from "./feed.ts";
import { sendOrders } from "./outbox.ts";
import type { Integration } from "./settings.ts";
import { tellTeam } from "./team.ts";

const roundTime = 60_000;
const everyMs = 15_000;

/** Runs what the integration does by itself. It has its own time, so that the store never waits for superbaileys. */
export function startIntegration(store: Store, integration: Integration) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const round = async () => {
    const answered = await work(store, integration);
    if (!stopped) timer = setTimeout(round, answered ? everyMs : roundTime);
  };
  void round();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** One round. False when superbaileys was silent. Each step has a minute, so that none takes the time of another. */
export async function work(store: Store, integration: Integration) {
  const attempt = async <T>(name: string, step: () => Promise<T>) =>
    step().catch((error: Error) => {
      console.error(`${name} failed:`, error.name);
      return null;
    });
  await attempt("settleSales", () => settleSales(store));
  const answered = await attempt("sendOrders", () => sendOrders(store, integration, Date.now() + roundTime));
  // Whoever did not take an order would not take this one either.
  const told = answered === false ? false : await attempt("tellTeam", () => tellTeam(store, integration));
  await attempt("askAgain", () => askAgain(store, Date.now() + roundTime));
  await attempt("askSalesAgain", () => askSalesAgain(store, Date.now() + roundTime));
  await attempt("completeSales", () => completeSales(store));
  await attempt("readFeed", () => readFeed(store, integration, Date.now() + roundTime));
  await attempt("forgetMessages", () => forgetMessages(store));
  await attempt("forgetBuyers", () => forgetBuyers(store));
  return answered !== false && told !== false;
}

/** Messages are listed for 30 days. Of the changes of an order, the last one is always needed. */
export async function forgetMessages({ database }: Store) {
  await database.query("DELETE FROM integration_messages WHERE at < now() - interval '30 days'");
  await database.query(
    `DELETE FROM order_changes WHERE at < now() - interval '30 days' AND EXISTS (SELECT 1 FROM order_changes AS newer
       WHERE newer.order_id = order_changes.order_id AND newer.version > order_changes.version)`,
  );
}
