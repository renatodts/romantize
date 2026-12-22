import type { Context, MiddlewareHandler } from "hono";
import { failure } from "../failure.ts";

interface Limit {
  windowMs: number;
  /** For one address. */
  each: number;
  /** For everyone together, so that many addresses cannot use up a service. */
  all: number;
  /** Does not count a request answered with 400, so that correcting a form uses up nothing. */
  forgives?: boolean;
  /** The answer of a refusal, where it is not the usual one. */
  refusal?: object;
}

/** Who asks. The proxy adds the address it saw at the end. Anything before it was sent by the visitor. */
export const addressOf = (c: Context) => c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "";

/** Refuses with 429 after too many requests. The counts live in memory and start again with the API. */
export function limited({ windowMs, each, all, forgives = false, refusal = failure("too_many") }: Limit): MiddlewareHandler {
  let counts = new Map<string, number>();
  let total = 0;
  let endsAt = 0;
  return async (c, next) => {
    const now = Date.now();
    if (now >= endsAt) {
      counts = new Map();
      total = 0;
      endsAt = now + windowMs;
    }
    const address = addressOf(c);
    const count = (counts.get(address) ?? 0) + 1;
    if (count > each || total >= all) {
      c.header("Retry-After", String(Math.ceil((endsAt - now) / 1000)));
      return c.json(refusal, 429);
    }
    counts.set(address, count);
    total++;
    await next();
    if (!forgives || c.res.status !== 400 || !counts.has(address)) return;
    counts.set(address, (counts.get(address) ?? 1) - 1);
    total--;
  };
}
