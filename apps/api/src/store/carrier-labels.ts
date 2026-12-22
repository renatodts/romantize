import { createHmac, timingSafeEqual } from "node:crypto";
import type { CompanyForm } from "@romantize/core";
import type { Queries } from "../database.ts";
import { calculate, type Parcel, reais, simulatedCarriers } from "./carriers.ts";
import { callService, record, ServiceError } from "./outside.ts";

/** What it costs to send a parcel by the service that the customer chose, and the package it goes in. */
export interface LabelQuote {
  priceCents: number;
  volume: { height: number; width: number; length: number; weight: number };
}

export interface Recipient {
  name: string;
  email: string;
  whatsapp: string;
  cpf: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
}

export interface LabelRequest {
  /** The number of the order. */
  reference: string;
  serviceId: string;
  from: CompanyForm;
  to: Recipient;
  volume: LabelQuote["volume"];
  items: { name: string; quantity: number; priceCents: number }[];
  /** Empty without an invoice, and the parcel then goes with a declaration of its contents. */
  invoiceKey: string;
  /** The price of the quote. */
  offeredCents: number;
}

/**
 * `cart`: not paid yet. `paid`: still to be generated. `ready`: can be printed. `canceled`: no longer
 * good. `gone`: not in the answer, which alone does not say that it was not paid. `unknown`: something that this code does not know, and that changes nothing.
 */
export type LabelState =
  | "cart"
  | "paid"
  | "ready"
  | "posted"
  | "delivered"
  | "undelivered"
  | "canceled"
  | "gone"
  | "unknown";

export interface Label {
  state: LabelState;
  tracking: string;
  /** Something that stopped it, in words for the team. */
  problem: string;
}

/** Who sells the labels. Every step can be asked again, and what counts is what `read` says afterwards. */
export interface Labels {
  name: "simulated" | "melhor-envio";
  /** Null when the service does not take this parcel, or takes it in more than one package. */
  quote(parcel: Parcel, serviceId: string): Promise<LabelQuote | null>;
  /** Makes a label that costs nothing until it is paid. */
  add(request: LabelRequest): Promise<{ id: string; priceCents: number }>;
  /** Takes out one that was not paid. */
  remove(id: string): Promise<void>;
  pay(id: string): Promise<void>;
  generate(id: string): Promise<void>;
  read(ids: string[]): Promise<Map<string, Label>>;
  /** Where the file to print is, or null when there is nothing to print. */
  file(id: string): Promise<string | null>;
  cancel(id: string): Promise<void>;
}

const digits = (text: string) => text.replace(/\D/g, "");
/** Without the country, as carriers write it. */
const phone = (whatsapp: string) => digits(whatsapp).replace(/^55(?=\d{10,11}$)/, "");

const states: Record<string, LabelState> = {
  pending: "cart",
  released: "paid",
  generated: "ready",
  received: "ready",
  paused: "ready",
  suspended: "ready",
  posted: "posted",
  delivered: "delivered",
  undelivered: "undelivered",
  canceled: "canceled",
  cancelled: "canceled",
  expired: "canceled",
};

const stops: Record<string, string> = {
  paused: "A entrega está pausada na transportadora.",
  suspended: "A etiqueta está suspensa no Melhor Envio.",
};

/** The labels of Melhor Envio. Its only address here is the sandbox, where nothing is charged or sent. */
export function melhorEnvioLabels(
  token: string,
  contact: () => Promise<string>,
  base = "https://sandbox.melhorenvio.com.br",
): Labels {
  const call = async (method: string, path: string, body?: unknown) =>
    callService("Melhor Envio", `${base}/api/v2/me${path}`, {
      method,
      body,
      headers: { authorization: `Bearer ${token}`, "user-agent": `Romantize (${await contact()})` },
    });
  return {
    name: "melhor-envio",
    async quote(parcel, serviceId) {
      if (!/^\d+$/.test(serviceId)) return null;
      const answers = (await calculate(token, base, parcel, serviceId)).map(record);
      const service = answers.find(({ id, error }) => String(id) === serviceId && !error);
      const packages = Array.isArray(service?.packages) ? service.packages.map(record) : [];
      const priceCents = Math.round(Number(service?.price) * 100);
      const [only] = packages;
      if (!only || packages.length > 1 || !(priceCents > 0)) return null;
      const { height, width, length } = record(only.dimensions);
      const volume = { height: Number(height), width: Number(width), length: Number(length), weight: Number(only.weight) };
      return Object.values(volume).every((size) => size > 0) ? { priceCents, volume } : null;
    },
    async add({ reference, serviceId, from, to, volume, items, invoiceKey }) {
      const answer = record(
        await call("POST", "/cart", {
          service: Number(serviceId),
          from: {
            name: from.legalName,
            phone: phone(from.whatsapp),
            email: from.email,
            company_document: from.cnpj.replace(/[^0-9A-Z]/g, ""),
            ...(from.stateRegister ? { state_register: from.stateRegister } : {}),
            address: from.street,
            number: from.number,
            complement: from.complement,
            district: from.district,
            city: from.city,
            state_abbr: from.state,
            postal_code: digits(from.cep),
            country_id: "BR",
          },
          to: {
            name: to.name,
            phone: phone(to.whatsapp),
            email: to.email,
            document: to.cpf,
            address: to.street,
            number: to.number,
            complement: to.complement,
            district: to.district,
            city: to.city,
            state_abbr: to.state,
            postal_code: to.cep,
            country_id: "BR",
          },
          products: items.map(({ name, quantity, priceCents }) => ({
            name,
            quantity: String(quantity),
            unitary_value: reais(priceCents).toFixed(2),
          })),
          volumes: [volume],
          options: {
            insurance_value: reais(items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0)),
            receipt: false,
            own_hand: false,
            non_commercial: !invoiceKey,
            ...(invoiceKey ? { invoice: { key: invoiceKey } } : {}),
            platform: "Romantize",
            tags: [{ tag: `Pedido ${reference}`, url: null }],
          },
        }),
      );
      const priceCents = Math.round(Number(answer.price) * 100);
      if (typeof answer.id !== "string" || !answer.id || !(priceCents > 0)) {
        throw new ServiceError("Melhor Envio", 200, "no_label");
      }
      return { id: answer.id, priceCents };
    },
    async remove(id) {
      await call("DELETE", `/cart/${encodeURIComponent(id)}`);
    },
    async pay(id) {
      await call("POST", "/shipment/checkout", { orders: [id] });
    },
    async generate(id) {
      await call("POST", "/shipment/generate", { orders: [id] });
    },
    async read(ids) {
      const answer = record(await call("POST", "/shipment/tracking", { orders: ids }));
      return new Map(ids.map((id) => [id, readLabel(answer[id])]));
    },
    async file(id) {
      const url =
        addressIn(await call("GET", `/imprimir/pdf/${encodeURIComponent(id)}`).catch(() => null)) ??
        addressIn(await call("POST", "/shipment/print", { orders: [id], mode: "private" }));
      if (!url) throw new ServiceError("Melhor Envio", 200, "no_file");
      return url;
    },
    async cancel(id) {
      await call("POST", "/shipment/cancel", {
        order: { id, reason_id: "2", description: "Pedido cancelado ou etiqueta não usada" },
      });
    },
  };
}

function readLabel(value: unknown): Label {
  if (!value) return { state: "gone", tracking: "", problem: "" };
  const { status, tracking } = record(value);
  return {
    state: states[String(status)] ?? "unknown",
    tracking: typeof tracking === "string" ? tracking.trim().slice(0, 40) : "",
    problem: stops[String(status)] ?? "",
  };
}

/** The address alone, or in the first field that has one. Only a secure one is opened. */
function addressIn(answer: unknown): string | null {
  const found = [answer, ...(Array.isArray(answer) ? answer : []), ...Object.values(record(answer))].find(
    (value): value is string => typeof value === "string" && URL.canParse(value) && new URL(value).protocol === "https:",
  );
  return found ?? null;
}

/** Checks the signature on a notice, made over the body exactly as it came. The documentation shows it in base64. */
export function isFromMelhorEnvio(secret: string, signature: string, body: string) {
  const right = createHmac("sha256", secret).update(body).digest();
  return (["base64", "hex"] as const).some((encoding) => {
    const given = Buffer.from(signature, encoding);
    return given.length === right.length && timingSafeEqual(given, right);
  });
}

/** The label that a notice is about: `{ event, data: { id } }`. */
export function noticedLabel(body: string): string | null {
  try {
    const { id } = record(record(JSON.parse(body)).data);
    return typeof id === "string" && id !== "" && id.length <= 100 ? id : null;
  } catch {
    return null;
  }
}

/** What the service wrote when it refused something, for the team to read. Never for the log. */
export function refusalText(error: ServiceError) {
  const { message, error: reason, errors } = record(error.answer);
  const details = Object.values(record(errors)).flat();
  const texts = [...details, message, reason].filter((text): text is string => typeof text === "string" && text !== "");
  return [...new Set(texts)].join(" ").slice(0, 200);
}

/** Whether the service understood what was asked and said no. Its own trouble, or the store's access, is not that. */
export const wasRefused = (error: unknown): error is ServiceError =>
  error instanceof ServiceError && error.status >= 400 && error.status < 500 && ![401, 403, 408, 429].includes(error.status);

const simulatedStep = 2 * 60_000;

/**
 * Labels that cost nothing and go nowhere: posted 2 minutes after they are made, and delivered 2 minutes
 * later. The id says when it was made, so only a cancellation is stored and a restart changes nothing.
 */
export function simulatedLabels(database: Queries): Labels {
  const stateOf = (id: string): LabelState => {
    const age = Date.now() - Number(id.split(".")[0]);
    return age < simulatedStep ? "ready" : age < simulatedStep * 2 ? "posted" : "delivered";
  };
  return {
    name: "simulated",
    async quote(parcel, serviceId) {
      const option = (await simulatedCarriers(parcel)).find(({ id }) => id === serviceId);
      return option ? { priceCents: option.priceCents, volume: { height: 12, width: 20, length: 20, weight: 1 } } : null;
    },
    async add({ reference, offeredCents }) {
      return { id: `${Date.now()}.${reference}`, priceCents: offeredCents };
    },
    async remove() {},
    async pay() {},
    async generate() {},
    async read(ids) {
      const { rows } = await database.query<{ id: string }>(
        "SELECT gateway_id AS id FROM simulated_ends WHERE gateway_id = ANY($1)",
        [ids],
      );
      const canceled = new Set(rows.map(({ id }) => id));
      return new Map(
        ids.map((id) => [
          id,
          {
            state: canceled.has(id) ? ("canceled" as const) : stateOf(id),
            tracking: `TESTE${id.split(".").at(-1)}`,
            problem: "",
          },
        ]),
      );
    },
    async file() {
      return null;
    },
    async cancel(id) {
      if (stateOf(id) !== "ready") return;
      await database.query("INSERT INTO simulated_ends (gateway_id, state) VALUES ($1, 'canceled') ON CONFLICT DO NOTHING", [id]);
    },
  };
}
