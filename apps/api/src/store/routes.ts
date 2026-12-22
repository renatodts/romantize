import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { parseCep } from "../admin/fields.ts";
import { type Accounts, customerOf } from "../account/auth.ts";
import { failure } from "../failure.ts";
import { jsonBody } from "../staff/routes.ts";
import { cancelOrder } from "./cancel.ts";
import { isFromMelhorEnvio, noticedLabel } from "./carrier-labels.ts";
import { chargeCard } from "./cards.ts";
import { isSigned } from "./gateways.ts";
import { addressOf, limited } from "./limits.ts";
import { logged } from "./outside.ts";
import { receiveLabelNotice } from "./parcels.ts";
import { restartPix, showOrder } from "./payments.ts";
import { withdraw } from "./progress.ts";
import { createOrder, orderSale, quote, quoteSale } from "./purchase.ts";
import { Refusal, type StoreProblem, unavailable } from "./refusal.ts";
import { showSale } from "./sales.ts";
import type { Store } from "./store.ts";
import { receiveNotice } from "./tending.ts";
import { rememberVisitors } from "./visitors.ts";

const statuses: Record<StoreProblem, 404 | 409 | 422 | 503> = {
  not_for_sale: 409,
  sold_out: 409,
  no_shipping: 422,
  price_changed: 409,
  no_pickup: 409,
  request_reused: 409,
  not_found: 404,
  not_awaiting: 409,
  card_checking: 409,
  too_many_cards: 409,
  not_cancelable: 409,
  signed_out: 409,
  not_withdrawable: 409,
  not_now: 409,
  asked_to_cancel: 409,
  has_label: 409,
  changed_elsewhere: 409,
  refund_over: 409,
  not_returned: 409,
  no_label: 409,
  other_origin: 409,
  label_refused: 409,
  sale_over: 409,
  too_many_waiting: 409,
  message_unsure: 409,
  message_sent: 409,
  crm_waiting: 409,
  unavailable: 503,
};

const minute = 60_000;

/** The routes of the store, for `/api`. Null leaves only their addresses, which say that it is off. */
export function storeRoutes(store: Store | null, accounts: Accounts | null = null) {
  const routes = new Hono();
  const paths = ["/cep/:cep", "/shipping/quotes", "/orders", "/orders/*", "/sales/*", "/webhooks/mercado-pago", "/webhooks/melhor-envio"];
  if (!store) {
    for (const path of paths) routes.all(path, (c) => c.json(failure("store_off"), 503));
    return routes;
  }

  for (const path of paths) {
    routes.use(path, bodyLimit({ maxSize: 10_000, onError: (c) => c.json(failure("too_large"), 413) }));
    routes.use(path, async (c, next) => {
      await next();
      c.header("Cache-Control", "no-store");
    });
  }
  const lookups = limited({ windowMs: minute, each: 30, all: 300 });
  const newOrders = limited({ windowMs: 60 * minute, each: 10, all: 100, forgives: true });
  const visitorAt = rememberVisitors();
  const readings = limited({ windowMs: minute, each: 60, all: 1200 });

  routes.get("/cep/:cep", lookups, async (c) => {
    const cep = parseCep(c.req.param("cep"));
    if (!cep) return c.json(failure("invalid", { fields: { cep: "invalid" } }), 400);
    return answer(c, async () => {
      const address = await store.findAddress(cep).catch(unavailable);
      if (!address) throw new Refusal("not_found");
      return address;
    });
  });
  routes.post("/shipping/quotes", lookups, async (c) => {
    const body = await jsonBody(c);
    return answer(c, () => quote(store, body));
  });
  routes.post("/orders", newOrders, async (c) => {
    const body = await jsonBody(c);
    const customer = body.account === true && accounts ? await customerOf(accounts, c) : null;
    return answer(c, () => createOrder(store, body, customer, null, visitorAt(addressOf(c))), 201);
  });
  routes.get("/orders/:number", readings, (c) =>
    answer(c, () => showOrder(store, c.req.param("number"), c.req.header("x-order-key") ?? "")),
  );
  routes.post("/orders/:number/payment", lookups, (c) =>
    answer(c, () => restartPix(store, c.req.param("number"), c.req.header("x-order-key") ?? "")),
  );

  routes.post("/orders/:number/cancel", lookups, (c) =>
    answer(c, () => cancelOrder(store, c.req.param("number"), c.req.header("x-order-key") ?? "")),
  );
  routes.post("/orders/:number/withdraw", lookups, (c) =>
    answer(c, () => withdraw(store, c.req.param("number"), c.req.header("x-order-key") ?? "")),
  );
  const saleKey = (c: Context) => c.req.header("x-sale-key") ?? "";
  routes.get("/sales/:id", readings, (c) => answer(c, () => showSale(store, c.req.param("id") ?? "", saleKey(c))));
  routes.post("/sales/:id/quotes", lookups, async (c) => {
    const body = await jsonBody(c);
    return answer(c, () => quoteSale(store, c.req.param("id"), saleKey(c), body));
  });
  routes.post("/sales/:id/order", newOrders, async (c) => {
    const body = await jsonBody(c);
    return answer(c, () => orderSale(store, c.req.param("id"), saleKey(c), body), 201);
  });

  // Someone with a list of stolen cards finds out little here.
  const charges = limited({ windowMs: 60 * minute, each: 10, all: 100 });
  routes.post("/orders/:number/card", charges, async (c) => {
    const body = await jsonBody(c);
    return answer(c, () => chargeCard(store, c.req.param("number"), c.req.header("x-order-key") ?? "", body));
  });

  routes.post("/webhooks/mercado-pago", async (c) => {
    const id = c.req.query("data.id") ?? "";
    const requestId = c.req.header("x-request-id") ?? "";
    const signature = c.req.header("x-signature") ?? "";
    if (!id || id.length > 100 || !store.webhookSecret || !isSigned(store.webhookSecret, signature, requestId, id)) {
      return c.json(failure("not_signed"), 401);
    }
    await receiveNotice(store, id, requestId);
    return c.body(null, 200);
  });

  routes.post("/webhooks/melhor-envio", async (c) => {
    const body = await c.req.text();
    if (!store.labelSecret || !isFromMelhorEnvio(store.labelSecret, c.req.header("x-me-signature") ?? "", body)) {
      return c.json(failure("not_signed"), 401);
    }
    const id = noticedLabel(body);
    // Answered even when Melhor Envio is silent now, because the job asks again.
    if (id) await receiveLabelNotice(store, id).catch(logged);
    return c.body(null, 200);
  });
  return routes;
}

export async function answer(c: Context, work: () => Promise<object>, status: 200 | 201 = 200) {
  try {
    return c.json(await work(), status);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    if (error.problem === "invalid") return c.json(failure("invalid", { fields: error.fields }), 400);
    return c.json(failure(error.problem), statuses[error.problem]);
  }
}
