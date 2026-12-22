import { type Context, Hono } from "hono";
import type { Writer } from "./crm-messages.ts";
import { failure } from "../failure.ts";
import { jsonBody, type StaffEnv } from "../staff/routes.ts";
import { cancelByTeam } from "./cancel.ts";
import { buyLabel, cancelLabel, labelFile, offerLabel } from "./labels.ts";
import { writeAboutOrder } from "./writing.ts";
import { keepOrder, markDelivered, markInvoice, markBack, markSent, recordGaveUp, startPreparing } from "./progress.ts";
import { answer } from "./routes.ts";
import { confirmReturned } from "./refunds.ts";
import { markChecked } from "./sales.ts";
import type { Store } from "./store.ts";
import { readTeamOrder } from "./team-orders.ts";

type Step = (store: Store, author: Writer, number: string, body: Record<string, unknown>) => Promise<unknown>;

const steps: Record<string, Step> = {
  preparing: startPreparing,
  invoice: markInvoice,
  sent: markSent,
  delivered: markDelivered,
  returned: markBack,
  kept: keepOrder,
  "gave-up": recordGaveUp,
  cancel: cancelByTeam,
  refunded: confirmReturned,
  label: buyLabel,
  "label/cancel": cancelLabel,
  messages: writeAboutOrder,
  checked: markChecked,
};

/** The orders for the team, for `/api/admin/orders`, behind the panel's guard. */
export function teamOrderRoutes(store: Store | null) {
  const routes = new Hono<StaffEnv>();
  if (!store) {
    routes.all("*", (c) => c.json(failure("store_off"), 503));
    return routes;
  }
  routes.get("/:number", (c) => answer(c, () => readTeamOrder(store, c.req.param("number"))));

  routes.get("/:number/label", (c) => answer(c, () => offerLabel(store, c.req.param("number"))));
  routes.get("/:number/label/file", (c) => answer(c, () => labelFile(store, c.req.param("number"))));

  /** Does something with an order, and answers with how it is now. */
  const change = async (c: Context<StaffEnv>, number: string, work: Step) => {
    const body = await jsonBody(c);
    return answer(c, async () => {
      await work(store, c.get("staff"), number, body);
      return readTeamOrder(store, number);
    });
  };
  for (const [name, work] of Object.entries(steps)) {
    routes.post(`/:number/${name}`, (c) => change(c, c.req.param("number"), work));
  }
  return routes;
}
