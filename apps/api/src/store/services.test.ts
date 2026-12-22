import { createHmac } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../database.ts";
import { createTestDatabase } from "../pglite.testing.ts";
import { viaCep } from "./addresses.ts";
import { melhorEnvio, type Parcel, simulatedCarriers } from "./carriers.ts";
import { type Gateway, isSigned, mercadoPago, returnedNothing, simulatedGateway } from "./gateways.ts";
import { ServiceError } from "./outside.ts";
import { resend } from "./outbox.ts";
import { onlyTestAccount, readStore } from "./store.ts";

// A local server that answers in the shapes the services document.
let server: Server;
let database: Database;
let simulation: Gateway;
let base = "";
let answers: Record<string, [status: number, body: unknown]> = {};
let received: { path: string; headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  ({ database } = await createTestDatabase());
  simulation = simulatedGateway(database);
  server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const path = `${request.method} ${request.url}`;
    received.push({ path, headers: request.headers, body });
    const [status, answer] = answers[path] ?? [404, {}];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(typeof answer === "string" ? answer : JSON.stringify(answer));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  answers = {};
  received = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const parcel: Parcel = {
  fromCep: "88010000",
  toCep: "01310100",
  items: [
    { sizeId: "s", quantity: 1, weightG: 410, lengthCm: 10, widthCm: 11, heightCm: 12, priceCents: 6990 },
    { sizeId: "t", quantity: 3, weightG: 250, lengthCm: 8, widthCm: 8, heightCm: 9, priceCents: 5000 },
  ],
  contact: "loja@romantize.test",
};
const payer = { name: "Ana Maria Souza", email: "ana@example.com", cpf: "52998224725" };
const quotes = "POST /api/v2/me/shipment/calculate";
const service = {
  id: 1,
  name: "PAC",
  price: "20.10",
  custom_price: "18.90",
  delivery_time: 6,
  custom_delivery_time: 5,
  company: { name: "Correios" },
};
const option = { id: "1", name: "Correios PAC", priceCents: 1890, days: 5 };

test("Melhor Envio gets kilos and reais, and answers with the store's own prices", async () => {
  answers[quotes] = [200, [service, { id: 2, name: "SEDEX", error: "Serviço indisponível" }, { id: 3, price: "x" }]];
  expect(await melhorEnvio("t", base)(parcel)).toEqual([option]);
  expect(received[0]?.headers).toMatchObject({ authorization: "Bearer t", "user-agent": "Romantize (loja@romantize.test)" });
  expect(JSON.parse(received[0]?.body ?? "")).toMatchObject({
    from: { postal_code: "88010000" },
    to: { postal_code: "01310100" },
    products: [
      { id: "s", width: 11, height: 12, length: 10, weight: 0.41, insurance_value: 69.9, quantity: 1 },
      { id: "t", width: 8, height: 9, length: 8, weight: 0.25, insurance_value: 50, quantity: 3 },
    ],
  });
});

test("Melhor Envio may answer with one service instead of a list, or refuse", async () => {
  answers[quotes] = [200, service];
  expect(await melhorEnvio("t", base)(parcel)).toEqual([option]);
  answers[quotes] = [401, { message: "Unauthenticated." }];
  await expect(melhorEnvio("t", base)(parcel)).rejects.toThrow("Melhor Envio answered 401");
  answers[quotes] = [200, "<html>"];
  await expect(melhorEnvio("t", base)(parcel)).rejects.toThrow("not_json");
});

test("the simulated carriers charge for the weight of everything", async () => {
  const [one] = await simulatedCarriers({ ...parcel, items: parcel.items.slice(0, 1) });
  const [all] = await simulatedCarriers(parcel);
  // 410 g fill one step of 500 g, and 1160 g fill three.
  expect((all?.priceCents ?? 0) - (one?.priceCents ?? 0)).toBe(300);
});

test("ViaCEP tells an address from a CEP that does not exist", async () => {
  answers["GET /ws/88010000/json/"] = [200, { logradouro: "Rua X", bairro: "Centro", localidade: "Florianópolis", uf: "SC" }];
  answers["GET /ws/99999999/json/"] = [200, { erro: "true" }];
  expect(await viaCep(base)("88010000")).toEqual({
    street: "Rua X",
    district: "Centro",
    city: "Florianópolis",
    state: "SC",
  });
  expect(await viaCep(base)("99999999")).toBeNull();
});

test("Mercado Pago makes a Pix of one hour for the test payer", async () => {
  answers["POST /v1/orders"] = [
    201,
    {
      id: "ORD01",
      status: "action_required",
      transactions: { payments: [{ payment_method: { qr_code: "000201", ticket_url: "https://mp/t", qr_code_base64: "" } }] },
    },
  ];
  const pix = await mercadoPago("t", { test: true, base }).createPix({ reference: "ref", cents: 8390, key: "k", payer });
  expect(pix).toEqual({ id: "ORD01", code: "000201", url: "https://mp/t" });
  expect(received[0]?.headers["x-idempotency-key"]).toBe("k");
  expect(JSON.parse(received[0]?.body ?? "")).toMatchObject({
    external_reference: "ref",
    total_amount: "83.90",
    payer: { first_name: "APRO" },
    transactions: { payments: [{ amount: "83.90", payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: "PT60M" }] },
  });
});

test.each([
  ["processed", "accredited", "paid"],
  ["processed", "partially_refunded", "partial"],
  ["action_required", "waiting_transfer", "open"],
  ["processing", "in_process", "open"],
  ["canceled", "expired", "closed"],
  ["failed", "failed", "closed"],
  ["refunded", "refunded", "refunded"],
  ["charged_back", "in_process", "closed"],
])("a payment in %s / %s is %s", async (status, detail, state) => {
  answers["GET /v1/orders/ORD01"] = [
    200,
    { id: "ORD01", status, status_detail: detail, external_reference: "ref", total_amount: "83.90" },
  ];
  expect(await mercadoPago("t", { test: true, base }).read("ORD01")).toMatchObject({ id: "ORD01", state, reference: "ref", cents: 8390 });
});

const charge = {
  reference: "pay-1",
  cents: 8390,
  key: "k",
  payer,
  token: "tok",
  method: "master",
  type: "credit_card" as const,
  installments: 3,
};

test("Mercado Pago charges a card by its token, and answers with the interest", async () => {
  answers["POST /v1/orders"] = [
    201,
    {
      id: "ORD02",
      status: "processed",
      status_detail: "accredited",
      external_reference: "pay-1",
      total_amount: "83.90",
      total_paid_amount: "91.20",
    },
  ];
  expect(await mercadoPago("t", { test: true, base }).chargeCard(charge)).toEqual({
    id: "ORD02",
    state: "paid",
    reference: "pay-1",
    cents: 8390,
    chargedCents: 9120,
    problem: "",
  });
  expect(received[0]?.headers["x-idempotency-key"]).toBe("k");
  const body = JSON.parse(received[0]?.body ?? "");
  expect(body).toMatchObject({
    external_reference: "pay-1",
    total_amount: "83.90",
    transactions: {
      payments: [
        { amount: "83.90", payment_method: { id: "master", type: "credit_card", token: "tok", installments: 3 } },
      ],
    },
  });
  expect(JSON.stringify(body)).not.toContain("expiration_time");
});

test.each([
  [
    "the payment inside",
    {
      errors: [{ code: "failed" }],
      data: {
        id: "ORD03",
        status: "failed",
        external_reference: "pay-1",
        total_amount: "83.90",
        transactions: { payments: [{ status_detail: "card_disabled" }] },
      },
    },
    { id: "ORD03", problem: "card_disabled" },
  ],
  ["the reason alone", { errors: [{ code: "failed", details: ["PAY01: insufficient_amount"] }] }, { id: "", problem: "insufficient_amount" }],
  ["a sentence", { errors: [{ details: ["PAY01: talk to Ana"] }] }, { id: "", problem: "" }],
  ["nothing to read", "<html>", { id: "", problem: "" }],
])("a refused card with %s is an answer", async (_, body, expected) => {
  answers["POST /v1/orders"] = [402, body];
  expect(await mercadoPago("t", { test: true, base }).chargeCard(charge)).toMatchObject({ state: "closed", ...expected });
});

test("a charge is found by its reference, in the days it may be", async () => {
  const since = new Date(Date.now() - 60_000);
  vi.useFakeTimers({ toFake: ["Date"] });
  const query = new URLSearchParams({
    external_reference: "pay-1",
    begin_date: new Date(since.getTime() - 600_000).toISOString(),
    end_date: new Date().toISOString(),
  });
  const search = `GET /v1/orders?${query}`;
  const gateway = mercadoPago("t", { test: true, base });
  answers[search] = [200, { data: [{ id: "A", external_reference: "pay-10" }, { id: "B", external_reference: "pay-1" }] }];
  expect(await gateway.find("pay-1", since)).toBe("B");
  answers[search] = [200, { data: [] }];
  expect(await gateway.find("pay-1", since)).toBeNull();
  // Something else is not a "no".
  answers[search] = [200, {}];
  await expect(gateway.find("pay-1", since)).rejects.toThrow("no_list");
  vi.useRealTimers();
});

test("a simulated Pix that was canceled is not paid, and a paid one is not canceled", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const make = (key: string) => simulation.createPix({ reference: "ref", cents: 100, key, payer });
  const [canceled, paid] = [await make("a"), await make("b")];
  await simulation.cancel(canceled.id);
  vi.advanceTimersByTime(30_000);
  await simulation.cancel(paid.id);
  // Another copy of the API, or the same one after a restart.
  const again = simulatedGateway(database);
  expect([(await again.read(canceled.id)).state, (await again.read(paid.id)).state]).toEqual(["closed", "paid"]);
  vi.useRealTimers();
});

test("a simulated card ends as it was chosen to", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const pay = (token: string) => simulation.chargeCard({ ...charge, token });
  expect(await pay("simulated-approved")).toMatchObject({ state: "paid", reference: "pay-1", cents: 8390 });
  expect(await pay("simulated-refused")).toMatchObject({ state: "closed", problem: "insufficient_amount" });
  const { id, state } = await pay("simulated-review");
  expect(state).toBe("open");
  vi.advanceTimersByTime(60_000);
  expect((await simulation.read(id)).state).toBe("paid");
  vi.useRealTimers();
});

test("an error keeps the service's code, and nothing it wrote", async () => {
  answers["POST /v1/orders"] = [400, { errors: [{ code: "property_value", message: "ana@example.com is bad" }] }];
  const attempt = mercadoPago("t", { test: true, base }).createPix({ reference: "r", cents: 1, key: "k", payer });
  await expect(attempt).rejects.toThrow(/^Mercado Pago answered 400 \(property_value\)$/);
});

test("only the credential of a test account is used", async () => {
  answers["GET /users/me"] = [200, { tags: ["normal", "test_user"] }];
  expect((await onlyTestAccount("t", simulation, base)()).name).toBe("mercado-pago");
  answers["GET /users/me"] = [200, { tags: ["normal"] }];
  const real = onlyTestAccount("t", simulation, base);
  expect((await real()).name).toBe("simulation");
  expect((await real()).name).toBe("simulation");
  expect(received).toHaveLength(2);

  answers["GET /users/me"] = [500, {}];
  const later = onlyTestAccount("t", simulation, base);
  await expect(later()).rejects.toThrow("Mercado Pago answered 500");
  answers["GET /users/me"] = [200, { tags: ["test_user"] }];
  expect((await later()).name).toBe("mercado-pago");
});

test("Resend gets the email with its key", async () => {
  answers["POST /emails"] = [200, { id: "e" }];
  await resend("t", "Romantize <a@b.c>", base)({ key: "k", to: "x@y.z", replyTo: "loja@y.z", subject: "s", html: "h", text: "t" });
  expect(received[0]?.headers).toMatchObject({ authorization: "Bearer t", "idempotency-key": "k" });
  expect(JSON.parse(received[0]?.body ?? "")).toEqual({
    from: "Romantize <a@b.c>",
    to: ["x@y.z"],
    reply_to: "loja@y.z",
    subject: "s",
    html: "h",
    text: "t",
  });
});

test("a refund asks for everything, with a key of its own", async () => {
  answers["POST /v1/orders/ORD01/refund"] = [201, { id: "ORD01", status: "refunded" }];
  await mercadoPago("t", { test: true, base }).refund("ORD01", { cents: null, key: "k1" });
  expect(received[0]).toMatchObject({ body: "", headers: { "x-idempotency-key": "k1" } });
});

test("a refund of a part names the payment and the amount", async () => {
  answers["GET /v1/orders/ORD01"] = [200, { id: "ORD01", status: "processed", transactions: { payments: [{ id: "PAY01" }] } }];
  answers["POST /v1/orders/ORD01/refund"] = [201, { id: "ORD01", status: "processed", status_detail: "partially_refunded" }];
  await mercadoPago("t", { test: true, base }).refund("ORD01", { cents: 6500, key: "k2" });
  expect(received[1]?.headers["x-idempotency-key"]).toBe("k2");
  expect(JSON.parse(received[1]?.body ?? "")).toEqual({ transactions: [{ id: "PAY01", amount: "65.00" }] });
});

test.each([
  [0, "", false],
  [500, "idempotency_validation_failed", false],
  [409, "idempotency_key_already_used", false],
  [409, "order_refund_already_in_process", false],
  [400, "order_refund_already_in_process", false],
  [400, "insufficient_amount", true],
  [429, "too_many_requests", true],
])("a refund that failed with %s %s returned nothing: %s", (status, code, nothing) => {
  expect(returnedNothing(new ServiceError("Mercado Pago", status, code))).toBe(nothing);
});

test("a simulated payment is returned only after it was paid, and stays returned", async () => {
  const charge = { cents: 100, key: "k", payer, method: "visa", type: "credit_card" as const, installments: 1 };
  const paid = await simulation.chargeCard({ ...charge, reference: "a", token: "simulated-approved" });
  const review = await simulation.chargeCard({ ...charge, reference: "b", token: "simulated-review" });
  await simulation.refund(paid.id, { cents: 60, key: "k" });
  expect((await simulation.read(paid.id)).state).toBe("partial");
  await simulation.refund(paid.id, { cents: null, key: "k" });
  await simulation.refund(review.id, { cents: null, key: "k" });
  const again = simulatedGateway(database);
  expect([(await again.read(paid.id)).state, (await again.read(review.id)).state]).toEqual(["refunded", "open"]);
});

test("a signature covers the payment, the request and the time", () => {
  const sign = (text: string) => createHmac("sha256", "s").update(text).digest("hex");
  const v1 = sign("id:ORD01;request-id:r;ts:1;");
  expect(isSigned("s", `ts=1,v1=${v1}`, "r", "ORD01")).toBe(true);
  expect(isSigned("s", `ts=1,v1=${sign("id:ord01;request-id:r;ts:1;")}`, "r", "ORD01")).toBe(true);
  for (const [secret, header, request, id] of [
    ["x", `ts=1,v1=${v1}`, "r", "ORD01"],
    ["s", `ts=2,v1=${v1}`, "r", "ORD01"],
    ["s", `ts=1,v1=${v1}`, "q", "ORD01"],
    ["s", `ts=1,v1=${v1}`, "r", "ORD02"],
    ["s", "ts=1,v1=00", "r", "ORD01"],
    ["s", "", "r", "ORD01"],
  ] as const) {
    expect(isSigned(secret, header, request, id)).toBe(false);
  }
});

test("a simulated Pix pays itself, with nothing kept in memory", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const { id } = await simulation.createPix({ reference: "ref", cents: 8390, key: "k", payer });
  expect(await simulation.read(id)).toMatchObject({ id, state: "open", reference: "ref", cents: 8390 });
  vi.advanceTimersByTime(29_000);
  expect((await simulation.read(id)).state).toBe("open");
  vi.advanceTimersByTime(1_000);
  expect((await simulation.read(id)).state).toBe("paid");
  vi.useRealTimers();
});

test("STORE_MODE=test turns the store on in test, and what has no credential is simulated", async () => {
  const none = { test: false, real: false };
  const site = { SITE_URL: "https://loja.test" };
  for (const env of [{}, site, { ...site, STORE_MODE: "on" }, { STORE_MODE: "test" }]) {
    expect(readStore(env, database, none)).toBeNull();
  }
  const store = readStore({ ...site, STORE_MODE: "test" }, database, none);
  expect(store).toMatchObject({ test: true, sendEmail: null, webhookSecret: null, cards: { publicKey: null } });
  // The key of the form and the credential go together.
  const token = { ...site, STORE_MODE: "test", MERCADO_PAGO_TOKEN: "t" };
  expect(readStore(token, database, none)?.cards).toBeNull();
  expect(readStore({ ...token, MERCADO_PAGO_PUBLIC_KEY: "k" }, database, none)?.cards).toEqual({ publicKey: "k" });
  expect(readStore({ ...site, STORE_MODE: "test", MERCADO_PAGO_PUBLIC_KEY: "k" }, database, none)?.cards).toEqual({
    publicKey: null,
  });
  expect((await store?.gateway())?.name).toBe("simulation");
  expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/MERCADO_PAGO_TOKEN, MELHOR_ENVIO_TOKEN, RESEND_KEY$/));
});
