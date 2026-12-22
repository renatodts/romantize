import { randomUUID } from "node:crypto";
import type { Order, OrderAccess } from "@romantize/core";
import { createApi } from "../app.ts";
import type { Database } from "../database.ts";
import { createTestDatabase } from "../pglite.testing.ts";
import type { CarrierOption, Parcel } from "./carriers.ts";
import type { Gateway, GatewayPayment, PixRequest } from "./gateways.ts";
import type { Message } from "./outbox.ts";
import type { Store } from "./store.ts";

/** Fills in what the store needs to sell, and leaves `stock` units of every size. */
export async function fillStore(database: Database, stock: number) {
  await database.query(
    `UPDATE store_settings SET legal_name = 'Romantize Ltda', cnpj = '11222333000181', street = 'Rua das Flores',
       number = '10', district = 'Centro', city = 'Florianópolis', state = 'SC', cep = '88010000',
       email = 'loja@romantize.test', origin_cep = '88010000', preparation_days = 3, pickup = true`,
  );
  await database.query(
    "UPDATE product_sizes SET weight_g = 400, length_cm = 10, width_cm = 10, height_cm = 12, stock = $1",
    [stock],
  );
}

/** A gateway whose payments change only when a test says so. */
export class FakeGateway implements Gateway {
  name = "mercado-pago";
  readonly payments = new Map<string, GatewayPayment>();
  readonly requests: PixRequest[] = [];
  readonly canceled: string[] = [];
  /** Thrown by the next calls, until it is cleared. */
  error: Error | null = null;

  async createPix(request: PixRequest) {
    this.requests.push(request);
    if (this.error) throw this.error;
    const id = `ORD-${request.key}`;
    this.payments.set(id, { state: "open", reference: request.reference, cents: request.cents });
    return { id, code: `code-${request.key}`, url: null };
  }

  async read(id: string) {
    if (this.error) throw this.error;
    const payment = this.payments.get(id);
    if (!payment) throw new Error("no such payment");
    return { ...payment };
  }

  async cancel(id: string) {
    this.canceled.push(id);
    const payment = this.payments.get(id);
    if (payment?.state === "open") payment.state = "closed";
  }

  get last() {
    const id = [...this.payments.keys()].at(-1) ?? "";
    return { id, payment: this.payments.get(id) as GatewayPayment };
  }
}

export const pac: CarrierOption = { id: "1", name: "Correios PAC", priceCents: 1890, days: 5 };
export const sedex: CarrierOption = { id: "2", name: "Correios SEDEX", priceCents: 3250, days: 2 };

export const customer = {
  name: "Ana Souza",
  email: "Ana@Example.com",
  whatsapp: "(48) 93618-2576",
  cpf: "529.982.247-25",
  cep: "01310-100",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  district: "Bela Vista",
  city: "São Paulo",
  state: "SP",
};

let shared: Promise<Database> | undefined;

/** A store that sold nothing yet. The tests of one file share the database, because making one is slow. */
export async function createTestStore({ stock = 2, test = true } = {}) {
  shared ??= createTestDatabase().then(({ database }) => database);
  const database = await shared;
  await database.query(
    "TRUNCATE orders, order_items, payments, webhook_events, outbox_emails, stock_movements RESTART IDENTITY",
  );
  await database.query("UPDATE products SET published = true");
  await database.query("UPDATE product_sizes SET price_cents = CASE label WHEN '100 g' THEN 5000 ELSE 6500 END");
  await fillStore(database, stock);
  const gateway = new FakeGateway();
  const sent: Message[] = [];
  const carriers = { options: [sedex, pac] as CarrierOption[], asked: [] as Parcel[] };
  const store: Store = {
    database,
    siteUrl: "https://loja.test",
    test,
    findAddress: async (cep) =>
      cep === "01310100" ? { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" } : null,
    quoteShipping: async (parcel) => {
      carriers.asked.push(parcel);
      return carriers.options;
    },
    gateway: async () => gateway,
    sendEmail: async (message) => void sent.push(message),
    webhookSecret: "segredo",
  };
  const api = createApi(database, { store });
  /** The size on sale in these tests, unless it is told which. */
  const size = async (slug: string, label = "170 g") => {
    const { rows } = await database.query<{ id: string }>(
      `SELECT product_sizes.id FROM product_sizes JOIN products ON products.id = product_id
       WHERE slug = $1 AND label = $2`,
      [slug, label],
    );
    return rows[0]?.id ?? "";
  };
  const sizeId = await size("calma");

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    api.request(`/api${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const form = (changes: Record<string, unknown> = {}) => ({
    ...customer,
    requestKey: randomUUID(),
    items: [{ sizeId, quantity: 1 }],
    delivery: "carrier",
    shippingId: "1",
    expected: { itemsCents: 6500, shippingCents: 1890 },
    ...changes,
  });
  const order = async (changes?: Record<string, unknown>) => {
    const response = await post("/orders", form(changes));
    if (response.status !== 201) throw new Error(await response.text());
    return (await response.json()) as OrderAccess;
  };
  const show = async ({ number, key }: OrderAccess) => {
    // Lets the page ask the gateway again at once.
    await database.query("UPDATE payments SET checked_at = now() - interval '1 hour'");
    const response = await api.request(`/api/orders/${number}`, { headers: { "x-order-key": key } });
    return (await response.json()) as Order;
  };
  const count = async (table: string) =>
    Number((await database.query<{ count: string }>(`SELECT count(*) FROM ${table}`)).rows[0]?.count);
  return { api, store, database, gateway, sent, carriers, size, sizeId, post, form, order, show, count };
}
