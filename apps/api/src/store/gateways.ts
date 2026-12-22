import { createHmac, timingSafeEqual } from "node:crypto";
import { callService, record, ServiceError } from "./outside.ts";

export interface PixRequest {
  /** The order's id. It comes back in every answer about the payment. */
  reference: string;
  cents: number;
  /** Two requests with the same key make one Pix. */
  key: string;
}

export interface Pix {
  id: string;
  code: string;
  url: string | null;
}

export interface GatewayPayment {
  /** `closed`: it can no longer be paid. */
  state: "open" | "paid" | "closed";
  reference: string;
  cents: number;
}

export interface Gateway {
  name: string;
  createPix(request: PixRequest): Promise<Pix>;
  read(id: string): Promise<GatewayPayment>;
  cancel(id: string): Promise<void>;
}

/** How long a Pix can be paid. Mercado Pago takes 30 minutes or more. */
export const pixMinutes = 60;

/** Whether the gateway refused the request itself, so that repeating it would fail again. */
export function needsNewKey(error: unknown) {
  if (!(error instanceof ServiceError)) return false;
  if (["idempotency_key_already_used", "idempotency_validation_failed"].includes(error.code)) return true;
  return error.status >= 400 && error.status < 500 && ![408, 409, 423, 429].includes(error.status);
}

const over = ["canceled", "cancelled", "failed", "expired", "refunded", "charged_back"];

/** Mercado Pago, with the credential of a test account only. */
export function mercadoPagoTest(token: string, base = "https://api.mercadopago.com"): Gateway {
  const call = (path: string, method?: string, body?: unknown, key?: string) =>
    callService("Mercado Pago", base + path, {
      method,
      body,
      headers: { authorization: `Bearer ${token}`, ...(key ? { "x-idempotency-key": key } : {}) },
    });
  return {
    name: "mercado-pago",
    async createPix({ reference, cents, key }) {
      const amount = (cents / 100).toFixed(2);
      const answer = await call(
        "/v1/orders",
        "POST",
        {
          type: "online",
          processing_mode: "automatic",
          external_reference: reference,
          total_amount: amount,
          // Mercado Pago's own test payer, whose Pix is approved by itself.
          payer: { email: "test_payer@example.com", first_name: "APRO" },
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
      return { id, code: method.qr_code, url: typeof method.ticket_url === "string" ? method.ticket_url : null };
    },
    async read(id) {
      const answer = record(await call(`/v1/orders/${encodeURIComponent(id)}`));
      const { status, status_detail: detail } = answer;
      const paid = status === "processed" && detail === "accredited";
      const closed = over.includes(String(status)) || (status === "processed" && detail === "partially_refunded");
      return {
        state: paid ? "paid" : closed ? "closed" : "open",
        reference: String(answer.external_reference ?? ""),
        cents: Math.round(Number(answer.total_amount) * 100),
      };
    },
    async cancel(id) {
      await call(`/v1/orders/${encodeURIComponent(id)}/cancel`, "POST", undefined, `cancel-${id}`);
    },
  };
}

function firstPayment(order: unknown) {
  const { payments } = record(record(order).transactions);
  return record(Array.isArray(payments) ? payments[0] : undefined);
}

/**
 * Whether the credential belongs to a test account. A real one looks the same and would charge real
 * money, so anything but a clear yes is a no.
 */
export async function isTestAccount(token: string, base = "https://api.mercadopago.com") {
  const answer = await callService("Mercado Pago", `${base}/users/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const { tags } = record(answer);
  return Array.isArray(tags) && tags.includes("test_user");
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

const simulatedWait = 12_000;

/** A Pix that nobody can pay and that is paid by itself. Everything is in its id, so a restart changes nothing. */
export const simulatedGateway: Gateway = {
  name: "simulation",
  async createPix({ reference, cents, key }) {
    return { id: `${Date.now()}.${cents}.${reference}.${key}`, code: `PIX-DE-TESTE-ROMANTIZE-${key}`, url: null };
  },
  async read(id) {
    const [at, cents, reference = ""] = id.split(".");
    return { state: Date.now() - Number(at) < simulatedWait ? "open" : "paid", reference, cents: Number(cents) };
  },
  async cancel() {},
};
