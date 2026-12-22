import { createHmac, timingSafeEqual } from "node:crypto";
import { type CardType, simulatedCards } from "@romantize/core";
import type { Queries } from "../database.ts";
import { callService, record, ServiceError } from "./outside.ts";

/** Who pays, as the order has it. */
export interface Payer {
  name: string;
  email: string;
  /** Digits only. */
  cpf: string;
}

export interface PixRequest {
  /** The order's id. It comes back in every answer about the payment. */
  reference: string;
  cents: number;
  /** Two requests with the same key make one Pix. */
  key: string;
  payer: Payer;
}

export interface Pix {
  id: string;
  code: string;
  url: string | null;
}

export interface CardRequest {
  /** The payment's id. It is what the charge is looked up by when its answer is lost. */
  reference: string;
  cents: number;
  key: string;
  payer: Payer;
  /** Stands for the card, once, and only at the gateway that made it. */
  token: string;
  /** The brand, as the gateway names it. */
  method: string;
  type: CardType;
  installments: number;
}

export interface GatewayPayment {
  /** Empty when the gateway refused without saying it. */
  id: string;
  /** `closed`: it can no longer be paid. `partial`: some of the money went back. `refunded`: all of it did. */
  state: "open" | "paid" | "closed" | "partial" | "refunded";
  reference: string;
  cents: number;
  /** What the customer pays, with the interest of the installments. */
  chargedCents: number;
  /** Why a card was refused. */
  problem: string;
}

export interface RefundRequest {
  cents: number | null;
  key: string;
}

export interface Gateway {
  name: string;
  createPix(request: PixRequest): Promise<Pix>;
  /** Charges a card. A refusal is an answer; an error may mean that the charge was made. */
  chargeCard(request: CardRequest): Promise<GatewayPayment>;
  /** The id of the payment made with a reference since a time, or null when there is none to be seen. */
  find(reference: string, since: Date): Promise<string | null>;
  read(id: string): Promise<GatewayPayment>;
  cancel(id: string): Promise<void>;
  /**
   * Asks for some of the money back, or for all that is left when `cents` is null. Whether it went back is what
   * `read` says afterwards. Two requests with the same key return it once.
   */
  refund(id: string, request: RefundRequest): Promise<void>;
}

/** How long a Pix can be paid. Mercado Pago takes 30 minutes or more. */
export const pixMinutes = 60;

/** Whether the gateway refused the request itself, so that repeating it would fail again. */
export function needsNewKey(error: unknown) {
  if (!(error instanceof ServiceError)) return false;
  if (["idempotency_key_already_used", "idempotency_validation_failed"].includes(error.code)) return true;
  return error.status >= 400 && error.status < 500 && ![408, 409, 423, 429].includes(error.status);
}

/** Whether a charge that failed was surely not made. After anything else, it may have been. */
export function wasRefused(error: unknown) {
  if (!(error instanceof ServiceError)) return false;
  if (error.code === "idempotency_validation_failed") return true;
  return error.status >= 400 && error.status < 500 && ![408, 409, 423].includes(error.status);
}

/**
 * Whether a refund that failed surely returned nothing. One that is being processed says so with an error, and a
 * key that was used means that an earlier request arrived.
 */
export function returnedNothing(error: unknown) {
  if (!(error instanceof ServiceError) || error.code === "order_refund_already_in_process") return false;
  return error.status >= 400 && error.status < 500 && ![408, 409, 423].includes(error.status);
}

const over = ["canceled", "cancelled", "failed", "expired", "charged_back"];

/** Mercado Pago approves the Pix of its own test payer by itself. */
const testPayer = { email: "test_payer@example.com", first_name: "APRO" };

function payerOf({ name, email, cpf }: Payer) {
  const [first = "", ...others] = name.trim().split(/\s+/);
  return {
    email,
    first_name: first,
    ...(others.length > 0 ? { last_name: others.join(" ") } : {}),
    identification: { type: "CPF", number: cpf },
  };
}

/** Mercado Pago. In `test` every payment is of its test payer, and otherwise of the customer. */
export function mercadoPago(token: string, { test, base = "https://api.mercadopago.com" }: { test: boolean; base?: string }): Gateway {
  const call = (path: string, method?: string, body?: unknown, key?: string) =>
    callService("Mercado Pago", base + path, {
      method,
      body,
      headers: { authorization: `Bearer ${token}`, ...(key ? { "x-idempotency-key": key } : {}) },
    });
  return {
    name: "mercado-pago",
    async createPix({ reference, cents, key, payer }) {
      const amount = (cents / 100).toFixed(2);
      const answer = await call(
        "/v1/orders",
        "POST",
        {
          type: "online",
          processing_mode: "automatic",
          external_reference: reference,
          total_amount: amount,
          payer: test ? testPayer : payerOf(payer),
          transactions: {
            payments: [
              { amount, payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: `PT${pixMinutes}M` },
            ],
          },
        },
        key,
      );
      const { id } = record(answer);
      const method = record(firstPayment(answer).payment_method);
      if (typeof id !== "string" || typeof method.qr_code !== "string") {
        throw new ServiceError("Mercado Pago", 200, "no_pix");
      }
      const url = typeof method.ticket_url === "string" ? method.ticket_url : null;
      // Some test credentials look like real ones, and only this address tells. Nobody could pay it for real.
      if (!test && url && /sandbox/i.test(url)) throw new ServiceError("Mercado Pago", 200, "sandbox_pix");
      return { id, code: method.qr_code, url };
    },
    async chargeCard({ reference, cents, key, payer, token: card, method, type, installments }) {
      const amount = (cents / 100).toFixed(2);
      const body = {
        type: "online",
        processing_mode: "automatic",
        external_reference: reference,
        total_amount: amount,
        payer: test ? { email: testPayer.email } : payerOf(payer),
        transactions: { payments: [{ amount, payment_method: { id: method, type, token: card, installments } }] },
      };
      try {
        const answer = readPayment(record(await call("/v1/orders", "POST", body, key)));
        if (!answer.id) throw new ServiceError("Mercado Pago", 200, "no_order");
        return answer;
      } catch (error) {
        if (!(error instanceof ServiceError) || error.status !== 402) throw error;
        // The card was refused. The payment may come along, and the reason is in one place or the other.
        const { data, errors } = record(error.answer);
        const refused = readPayment(record(data));
        return { ...refused, state: "closed", problem: refused.problem || reasonOf(errors) };
      }
    },
    async find(reference, since) {
      // The clocks may differ, and an order can be looked for in 30 days at most.
      const query = new URLSearchParams({
        external_reference: reference,
        begin_date: new Date(since.getTime() - 10 * 60_000).toISOString(),
        end_date: new Date().toISOString(),
      });
      const { data } = record(await call(`/v1/orders?${query}`));
      if (!Array.isArray(data)) throw new ServiceError("Mercado Pago", 200, "no_list");
      const found = data.map(record).find((order) => order.external_reference === reference);
      return typeof found?.id === "string" ? found.id : null;
    },
    async read(id) {
      return readPayment(record(await call(`/v1/orders/${encodeURIComponent(id)}`)));
    },
    async cancel(id) {
      await call(`/v1/orders/${encodeURIComponent(id)}/cancel`, "POST", undefined, `cancel-${id}`);
    },
    async refund(id, { cents, key }) {
      const path = `/v1/orders/${encodeURIComponent(id)}`;
      let part: unknown;
      if (cents !== null) {
        const { id: payment } = firstPayment(await call(path));
        if (typeof payment !== "string") throw new ServiceError("Mercado Pago", 200, "no_payment");
        part = { transactions: [{ id: payment, amount: (cents / 100).toFixed(2) }] };
      }
      await call(`${path}/refund`, "POST", part, key);
    },
  };
}

function readPayment(order: Record<string, unknown>): GatewayPayment {
  const { status, status_detail: detail } = order;
  const paid = status === "processed" && detail === "accredited";
  const partial = status === "processed" && detail === "partially_refunded";
  const closed = over.includes(String(status));
  const cents = Math.round(Number(order.total_amount) * 100);
  const { status_detail: reason } = firstPayment(order);
  return {
    id: typeof order.id === "string" ? order.id : "",
    state: paid ? "paid" : partial ? "partial" : status === "refunded" ? "refunded" : closed ? "closed" : "open",
    reference: String(order.external_reference ?? ""),
    cents,
    chargedCents: Math.round(Number(order.total_paid_amount) * 100) || cents,
    problem: closed ? shortCode(reason) : "",
  };
}

/** `["PAY01: insufficient_amount"]` in `details` of an error. */
function reasonOf(errors: unknown) {
  const { details } = record(Array.isArray(errors) ? errors[0] : undefined);
  const text = Array.isArray(details) ? details[0] : details;
  return shortCode(typeof text === "string" ? text.split(":").at(-1)?.trim() : undefined);
}

/** Kept only when it is a code, and never a sentence. */
const shortCode = (value: unknown) => (typeof value === "string" && /^\w{1,60}$/.test(value) ? value : "");

function firstPayment(order: unknown) {
  const { payments } = record(record(order).transactions);
  return record(Array.isArray(payments) ? payments[0] : undefined);
}

/**
 * Whose the credential is, and whether that is a test account. A real one looks the same and would charge
 * real money, so anything but a clear yes is a no. `known` is false when the answer does not say.
 */
export async function accountOf(token: string, base = "https://api.mercadopago.com") {
  const answer = await callService("Mercado Pago", `${base}/users/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const { tags, nickname, id } = record(answer);
  const known = Array.isArray(tags) && id !== undefined && id !== null;
  return { known, test: Array.isArray(tags) && tags.includes("test_user"), name: `${nickname ?? "no name"} (${id ?? "no id"})` };
}

/** Checks the signature Mercado Pago puts on a notice about `dataId`. */
export function isSigned(secret: string, signature: string, requestId: string, dataId: string) {
  const parts = Object.fromEntries(signature.split(",").map((part) => part.trim().split("=", 2)));
  const { ts, v1 } = parts as { ts?: string; v1?: string };
  if (!ts || !/^\d+$/.test(ts) || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  // The documentation does not say which case an id with letters is signed in.
  return [dataId, dataId.toLowerCase()].some((id) => {
    const signed = `id:${id};${requestId && `request-id:${requestId};`}ts:${ts};`;
    return timingSafeEqual(createHmac("sha256", secret).update(signed).digest(), Buffer.from(v1, "hex"));
  });
}

const simulatedPixWait = 30_000;
const simulatedReview = 60_000;

/** What an id says of a simulated payment: when it was made, for how much, of what, and how it goes. */
function readSimulated(id: string): GatewayPayment {
  const [at, amount, reference = "", kind = ""] = id.split(".");
  const cents = Number(amount);
  const wait = { "simulated-approved": 0, "simulated-review": simulatedReview }[kind] ?? simulatedPixWait;
  const refused = kind === "simulated-refused";
  const state = refused ? "closed" : Date.now() - Number(at) < wait ? "open" : "paid";
  return { id, state, reference, cents, chargedCents: cents, problem: refused ? "insufficient_amount" : "" };
}

/**
 * A Pix that nobody can pay and that is paid by itself, and cards whose outcome is chosen in the form. Only
 * what is done to a payment afterwards is stored, so a restart changes nothing.
 */
export function simulatedGateway(database: Queries): Gateway {
  const end = (id: string, state: "canceled" | "refunded", cents: number | null = null) =>
    database.query("INSERT INTO simulated_ends (gateway_id, state, cents) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      id,
      state,
      cents,
    ]);
  return {
    name: "simulation",
    async createPix({ reference, cents, key }) {
      return { id: `${Date.now()}.${cents}.${reference}.${key}`, code: `PIX-DE-TESTE-ROMANTIZE-${key}`, url: null };
    },
    async chargeCard({ reference, cents, token }) {
      // The token of a real form, on a store whose account turned out not to be a test one, is approved.
      const outcome = simulatedCards.find((card) => card === token) ?? "simulated-approved";
      return readSimulated(`${Date.now()}.${cents}.${reference}.${outcome}`);
    },
    async find() {
      return null;
    },
    async read(id) {
      const { rows } = await database.query<{ state: string; cents: number | null }>(
        "SELECT state, cents FROM simulated_ends WHERE gateway_id = $1",
        [id],
      );
      if (!rows[0]) return readSimulated(id);
      const returned = rows[0].cents === null ? "refunded" : "partial";
      return { ...readSimulated(id), state: rows[0].state === "refunded" ? returned : "closed" };
    },
    async cancel(id) {
      if ((await this.read(id)).state === "open") await end(id, "canceled");
    },
    async refund(id, { cents }) {
      const { state } = await this.read(id);
      if (state === "paid") await end(id, "refunded", cents);
      if (state === "partial" && cents === null) {
        await database.query("UPDATE simulated_ends SET cents = NULL WHERE gateway_id = $1", [id]);
      }
    },
  };
}
