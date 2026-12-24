import { createHmac, randomUUID } from "node:crypto";
import type { Board, BoardList, BoardOrder, Order, OrderAccess, SaleAnswer, TeamOrder, TeamSaleDetail } from "@romantize/core";
import { Hono } from "hono";
import { Webhook } from "standardwebhooks";
import { createApi } from "../app.ts";
import type { Database } from "../database.ts";
import { createTestDatabase } from "../pglite.testing.ts";
import { type Label, type LabelQuote, type LabelRequest, type Labels, simulatedLabels } from "./carrier-labels.ts";
import type { CarrierOption, Parcel } from "./carriers.ts";
import { type CardRequest, type Gateway, type GatewayPayment, type PixRequest, type RefundRequest, simulatedGateway } from "./gateways.ts";
import type { Integration } from "../integration/settings.ts";
import { secretKey } from "../integration/signature.ts";
import { teamIntegrationRoutes } from "../integration/team-routes.ts";
import type { Message } from "./outbox.ts";
import { ServiceError } from "./outside.ts";
import type { StaffEnv } from "../staff/routes.ts";
import type { Store } from "./store.ts";
import { boardRoutes } from "./board.ts";
import { messageRoutes } from "./writing.ts";
import { teamOrderRoutes } from "./team-routes.ts";
import { teamSaleRoutes } from "./team-sales.ts";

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
  readonly refunded: string[] = [];
  readonly refunds: RefundRequest[] = [];
  /** Thrown by the next refunds, which do not happen. */
  refuses: Error | null = null;
  /** Refunds are accepted and do not happen yet. */
  keeps = false;
  /** Thrown by the next calls, until it is cleared. */
  error: Error | null = null;
  readonly charges: CardRequest[] = [];
  /** How the next cards end. */
  card: Pick<GatewayPayment, "state" | "problem"> = { state: "paid", problem: "" };
  /** The next charges are made, and their answers do not arrive. */
  loses = false;

  async createPix(request: PixRequest) {
    this.requests.push(request);
    if (this.error) throw this.error;
    const id = `ORD-${request.key}`;
    const { reference, cents } = request;
    this.payments.set(id, { id, state: "open", reference, cents, chargedCents: cents, problem: "" });
    return { id, code: `code-${request.key}`, url: null };
  }

  async chargeCard(request: CardRequest) {
    this.charges.push(request);
    if (this.error) throw this.error;
    const { reference, cents, installments } = request;
    const id = `ORD-${request.key}`;
    // One real a month of interest.
    const payment = { id, ...this.card, reference, cents, chargedCents: cents + (installments - 1) * 100 };
    this.payments.set(id, payment);
    if (this.loses) throw new ServiceError("Mercado Pago", 0);
    return { ...payment };
  }

  async find(reference: string) {
    if (this.error) throw this.error;
    return [...this.payments.values()].find((payment) => payment.reference === reference)?.id ?? null;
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

  async refund(id: string, request: RefundRequest) {
    this.refunded.push(id);
    this.refunds.push(request);
    if (this.error ?? this.refuses) throw this.error ?? this.refuses;
    const payment = this.payments.get(id);
    const { cents } = request;
    if (payment && !this.keeps && (payment.state === "paid" || (payment.state === "partial" && cents === null))) {
      payment.state = cents === null ? "refunded" : "partial";
    }
    if (this.loses) throw new ServiceError("Mercado Pago", 0);
  }

  get last() {
    const id = [...this.payments.keys()].at(-1) ?? "";
    return { id, payment: this.payments.get(id) as GatewayPayment };
  }
}

/** Labels that move only when a test says so. Like the real ones, it refuses to be paid twice. */
export class FakeLabels implements Labels {
  name = "melhor-envio" as const;
  offer: LabelQuote | null = { priceCents: 1700, volume: { height: 12, width: 20, length: 20, weight: 0.4 } };
  /** What the cart charges, when it is not the price that was offered. */
  cartCents: number | null = null;
  readonly labels = new Map<string, Label>();
  readonly requests: LabelRequest[] = [];
  /** How many times each label was paid for. */
  readonly paid: string[] = [];
  readonly removed: string[] = [];
  /** Steps that are done, and whose answer does not arrive. */
  loses: ("add" | "pay" | "generate" | "cancel")[] = [];
  /** Steps that are refused, and what is said. */
  refuses: Partial<Record<"add" | "pay" | "cancel", string>> = {};
  /** Nothing answers. */
  silent = false;

  private answer(step?: "add" | "pay" | "generate" | "cancel") {
    if (this.silent || (step && this.loses.includes(step))) throw new ServiceError("Melhor Envio", 0);
  }
  private refuse(step: "add" | "pay" | "cancel") {
    const message = this.refuses[step];
    if (message) throw new ServiceError("Melhor Envio", 422, "", { message });
  }
  private set(id: string, state: Label["state"]) {
    this.labels.set(id, { tracking: "", problem: "", ...this.labels.get(id), state });
  }

  async quote() {
    this.answer();
    return this.offer;
  }
  async add(request: LabelRequest) {
    if (this.silent) this.answer();
    this.refuse("add");
    this.requests.push(request);
    const id = `me-${this.requests.length}`;
    this.set(id, "cart");
    this.answer("add");
    return { id, priceCents: this.cartCents ?? this.offer?.priceCents ?? 0 };
  }
  async remove(id: string) {
    this.answer();
    this.removed.push(id);
    this.labels.delete(id);
  }
  async pay(id: string) {
    if (this.silent) this.answer();
    this.refuse("pay");
    if (this.labels.get(id)?.state !== "cart") throw new ServiceError("Melhor Envio", 422, "", { error: "já foram pagas" });
    this.paid.push(id);
    this.set(id, "paid");
    this.answer("pay");
  }
  async generate(id: string) {
    if (this.silent) this.answer();
    if (this.loses.includes("generate")) this.answer("generate");
    this.set(id, "ready");
  }
  async read(ids: string[]) {
    this.answer();
    return new Map(ids.map((id) => [id, this.labels.get(id) ?? { state: "gone" as const, tracking: "", problem: "" }]));
  }
  async file(id: string) {
    this.answer();
    return `https://etiquetas.test/${id}.pdf`;
  }
  async cancel(id: string) {
    if (this.silent) this.answer();
    this.refuse("cancel");
    this.set(id, "canceled");
    this.answer("cancel");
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

/** What a refusal says: its status, its code and the fields. */
export async function refusal(response: Response) {
  const { error } = (await response.json()) as { error: { code: string; fields?: Record<string, string> } };
  return [response.status, error.code, ...(error.fields ? [error.fields] : [])];
}

export const crmSecret = `whsec_${Buffer.from("the key of superbaileys in tests").toString("base64")}`;
export const crmReadKey = "what superbaileys shows to read".replaceAll(" ", "-");

const member = { id: "team-1", name: "Bia", email: "bia@romantize.test" };

let shared: ReturnType<typeof createTestDatabase> | undefined;

/** A store that sold nothing yet. The tests of one file share the database, because making one is slow. */
export async function createTestStore({ stock = 2, test = true } = {}) {
  shared ??= createTestDatabase();
  const { database, pool } = await shared;
  await database.query(
    "TRUNCATE admin_log, purchase_messages, orders, shipments, order_items, payments, webhook_events, refunds, outbox_emails, simulated_ends, stock_movements, customers, customer_sessions, customer_logins, customer_links, customer_addresses, won_sales, integration_messages, order_changes, order_sends, contacts, sale_requests RESTART IDENTITY",
  );
  await database.query("UPDATE integration_state SET feed_next = NULL, feed_asked_at = NULL, feed_read_at = NULL, feed_problem = '', team_seen = NULL, team_version = 0, team_accepted = 0, team_attempts = 0, team_next_at = now(), team_failing_since = NULL, team_stopped = false");
  await database.query(
    `INSERT INTO "user" ("id", "name", "email", "role", "emailVerified") VALUES ($1, $2, $3, 'staff', true) ON CONFLICT DO NOTHING`,
    [member.id, member.name, member.email],
  );
  await database.query("UPDATE products SET published = true, tracks_stock = true");
  await database.query("UPDATE product_sizes SET price_cents = CASE label WHEN '100 g' THEN 5000 ELSE 6500 END");
  await fillStore(database, stock);
  const gateway = new FakeGateway();
  const sent: Message[] = [];
  const labels = new FakeLabels();
  const carriers = { options: [sedex, pac] as CarrierOption[], asked: [] as Parcel[] };
  const store: Store = {
    database,
    siteUrl: "https://loja.test",
    test,
    sells: true,
    labelsUntil: null,
    findAddress: async (cep) =>
      cep === "01310100" ? { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" } : null,
    quoteShipping: async (parcel) => {
      carriers.asked.push(parcel);
      return carriers.options;
    },
    labels,
    simulatedLabels: simulatedLabels(database),
    gateway: async () => gateway,
    simulation: simulatedGateway(database),
    cards: { publicKey: "TEST-key" },
    sendEmail: async (message) => void sent.push(message),
    webhookSecret: "segredo",
    labelSecret: "segredo-me",
    crm: null,
    crmSales: null,
  };
  const integration: Integration = { receiveKey: secretKey(crmSecret), readKey: crmReadKey, send: null, feed: null, messages: false, sales: false };
  const api = createApi(database, { store, integration });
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
    payment: "pix",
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
  /** Sends a card for an order, as the gateway's form gives it. */
  const pay = ({ number, key }: OrderAccess, changes: Record<string, unknown> = {}) =>
    post(
      `/orders/${number}/card`,
      { token: "9f1c2ab34de5f6a7b8c9d0e1f2a3b4c5", method: "visa", type: "credit_card", installments: 3, ...changes },
      { "x-order-key": key },
    );
  const cancel = ({ number, key }: OrderAccess) => post(`/orders/${number}/cancel`, {}, { "x-order-key": key });
  const withdraw = ({ number, key }: OrderAccess) => post(`/orders/${number}/withdraw`, {}, { "x-order-key": key });
  const panel = new Hono<StaffEnv>();
  panel.use(async (c, next) => {
    c.set("staff", member);
    await next();
  });
  panel.route("/board", boardRoutes(store));
  panel.route("/orders", teamOrderRoutes(store));
  panel.route("/sales", teamSaleRoutes(store));
  panel.route("/messages", messageRoutes(store));
  panel.route("/", teamIntegrationRoutes(store, integration));
  /** What someone of the team, already inside the panel, asks about an order. The guard has its own tests. */
  const team = (number: number | string, step?: string, body?: unknown) =>
    panel.request(`/orders/${number}${step ? `/${step}` : ""}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  const teamOrder = async (...args: Parameters<typeof team>) => {
    const response = await team(...args);
    if (response.status !== 200) throw new Error(await response.text());
    return (await response.json()) as TeamOrder;
  };
  const read = async <T>(path: string) => (await (await panel.request(path)).json()) as T;
  const board = (show = "") => read<Board>(`/board?show=${show}`);
  const list = (query = "") => read<BoardList>(`/board/list?${query}`);
  /** What someone of the team does with a sale. */
  const teamSale = (path: string, body: object = {}) => panel.request(`/sales${path && `/${path}`}`, { method: "POST", body: JSON.stringify(body) });
  /** The sales that wait for something, or the ones that were lost, the newest first. */
  const teamSales = async (show: "open" | "lost" = "open") => {
    const { rows } = await database.query<{ id: string }>(
      "SELECT id FROM won_sales WHERE version > 0 AND order_id IS NULL ORDER BY created_at DESC, id",
    );
    const sales = await Promise.all(rows.map(async ({ id }) => (await read<TeamSaleDetail>(`/sales/${id}`)).card));
    return sales.filter(({ state, problem }) => (state === "canceled" && problem === null) === (show === "lost"));
  };
  /** The orders of a filter of the list, or of those that wait for the team, the newest first. */
  const teamList = async (query = "show=todo") =>
    (await list(query)).cards.filter((card): card is BoardOrder => card.kind === "order");
  /** An order whose Pix was paid. */
  const paidOrder = async (changes?: Record<string, unknown>) => {
    const access = await order(changes);
    gateway.last.payment.state = "paid";
    await show(access);
    return access;
  };
  /** Puts the end of every waiting order in the past. */
  const expire = (interval = "1 second") =>
    database.query(`UPDATE orders SET expires_at = now() - interval '${interval}' WHERE status = 'awaiting_payment'`);
  /** What Mercado Pago sends when something happens to a payment. */
  const notice = (id: string, { secret = "segredo", requestId = "r-1" } = {}) => {
    const v1 = createHmac("sha256", secret).update(`id:${id};request-id:${requestId};ts:1700000000;`).digest("hex");
    return post(`/webhooks/mercado-pago?data.id=${id}&type=order`, { action: "order.processed" }, {
      "x-signature": `ts=1700000000,v1=${v1}`,
      "x-request-id": requestId,
    });
  };
  /** What superbaileys sends, signed by the official library of Standard Webhooks. */
  const event = (type: string, data: Record<string, unknown>, { secret = crmSecret, at = new Date(), id = randomUUID() as string } = {}) => {
    const body = JSON.stringify({ type, timestamp: at.toISOString(), data });
    return api.request("/api/integration/events", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": String(Math.floor(at.getTime() / 1000)),
        "webhook-signature": new Webhook(secret).sign(id, at, body),
      },
      body,
    });
  };
  /** A sale of one candle, won there. */
  const won = (changes: Record<string, unknown> = {}) => ({
    id: "deal_88",
    version: 3,
    contact: { id: "ct_1", name: "Ana Souza", whatsapp: "5548936182576", email: null },
    items: [{ variantId: sizeId, quantity: 1 }],
    ...changes,
  });
  const taken = async (response: Response | Promise<Response>) => {
    const answer = await response;
    if (answer.status !== 200) throw new Error(await answer.text());
    return (await answer.json()) as { applied: boolean; sale: SaleAnswer };
  };
  /** Opens the link of a sale, as its page does. */
  const saleCall = (link: string, path = "", body?: unknown) => {
    const [, id, key = ""] = /venda\/([^#]+)#(.+)$/.exec(link) ?? [];
    return api.request(`/api/sales/${id}${path}`, {
      headers: { "x-sale-key": key, "content-type": "application/json" },
      ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
    });
  };
  const count = async (table: string) =>
    Number((await database.query<{ count: string }>(`SELECT count(*) FROM ${table}`)).rows[0]?.count);
  return { api, panel, integration, store, database, pool, gateway, labels, sent, carriers, size, sizeId, post, form, order, paidOrder, team, teamOrder, teamList, board, list, teamSale, teamSales, show, pay, cancel, withdraw, expire, notice, count, event, won, taken, saleCall };
}
