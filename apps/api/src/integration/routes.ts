import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { limited } from "../store/limits.ts";
import { sameKey } from "../store/orders.ts";
import { Refusal } from "../store/refusal.ts";
import { tellSale, WrongField } from "../store/sales.ts";
import type { Store } from "../store/store.ts";
import { takeMessage } from "./inbox.ts";
import { describeStore } from "./info.ts";
import { listChanged } from "./orders.ts";
import { listForSale } from "./products.ts";
import type { Integration } from "./settings.ts";
import { isSignedBy } from "./signature.ts";
import { listTeam } from "./team.ts";

const refused = (error: string) => ({ error });

/** What superbaileys calls. Its contract is docs/integration.md, so nothing here changes on one side only. */
export function integrationRoutes(store: Store | null, integration: Integration | null) {
  const routes = new Hono();
  routes.use(async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  routes.use(limited({ windowMs: 60_000, each: 600, all: 1200, refusal: refused("too_many") }));

  routes.post(
    "/events",
    bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json(refused("too_large"), 413) }),
    async (c) => {
      if (!store || !integration?.receiveKey) return c.json(refused("integration_off"), 503);
      const text = await c.req.text();
      const header = (name: string) => c.req.header(`webhook-${name}`) ?? "";
      const signed = { id: header("id"), timestamp: header("timestamp"), signature: header("signature") };
      if (!isSignedBy(integration.receiveKey, signed, text)) return c.json(refused("not_signed"), 401);
      try {
        return c.json(await takeMessage(store, parse(text), { direction: "in", id: signed.id }));
      } catch (error) {
        if (error instanceof WrongField) return c.json({ ...refused("invalid"), field: error.field }, 400);
        throw error;
      }
    },
  );

  const reading = (path: string, read: (store: Store, c: Context) => Promise<object>) =>
    routes.get(path, async (c) => {
      if (!store || !integration?.readKey) return c.json(refused("integration_off"), 503);
      const given = /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
      if (!sameKey(integration.readKey, given)) return c.json(refused("not_allowed"), 401);
      try {
        return c.json(await read(store, c));
      } catch (error) {
        if (error instanceof Refusal && error.problem === "not_found") return c.json(refused("not_found"), 404);
        if (error instanceof WrongField) return c.json({ ...refused("invalid"), field: error.field }, 400);
        // A change of an order took too long to be written. Asking again solves it.
        if (error instanceof Error && (error as { code?: string }).code === "55P03") return c.json(refused("busy"), 503);
        throw error;
      }
    });
  reading("/info", async (on) => describeStore(on));
  reading("/products", (on) => listForSale(on));
  reading("/team", (on) => listTeam(on));
  reading("/orders", async (on, c) => {
    const after = c.req.query("after") ?? "0";
    if (!/^\d{1,15}$/.test(after)) throw new WrongField("after");
    return listChanged(on, Number(after));
  });
  reading("/sales/:id", (on, c) => tellSale(on, (c.req.param("id") ?? "").replaceAll("\0", "")));
  return routes;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new WrongField("body");
  }
}
