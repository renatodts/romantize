import { createHmac } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createTestDatabase } from "../pglite.testing.ts";
import { viaCep } from "./addresses.ts";
import { melhorEnvio, type Parcel, simulatedCarriers } from "./carriers.ts";
import { isSigned, mercadoPagoTest, simulatedGateway } from "./gateways.ts";
import { resend } from "./outbox.ts";
import { onlyTestAccount, readStore } from "./store.ts";

// A local server that answers in the shapes the services document.
let server: Server;
let base = "";
let answers: Record<string, [status: number, body: unknown]> = {};
let received: { path: string; headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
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
  const pix = await mercadoPagoTest("t", base).createPix({ reference: "ref", cents: 8390, key: "k" });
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
  ["processed", "partially_refunded", "closed"],
  ["action_required", "waiting_transfer", "open"],
  ["processing", "in_process", "open"],
  ["canceled", "expired", "closed"],
  ["failed", "failed", "closed"],
  ["refunded", "refunded", "closed"],
])("a payment in %s / %s is %s", async (status, detail, state) => {
  answers["GET /v1/orders/ORD01"] = [
    200,
    { status, status_detail: detail, external_reference: "ref", total_amount: "83.90" },
  ];
  expect(await mercadoPagoTest("t", base).read("ORD01")).toEqual({ state, reference: "ref", cents: 8390 });
});

test("an error keeps the service's code, and nothing it wrote", async () => {
  answers["POST /v1/orders"] = [400, { errors: [{ code: "property_value", message: "ana@example.com is bad" }] }];
  const attempt = mercadoPagoTest("t", base).createPix({ reference: "r", cents: 1, key: "k" });
  await expect(attempt).rejects.toThrow(/^Mercado Pago answered 400 \(property_value\)$/);
});

test("only the credential of a test account is used", async () => {
  answers["GET /users/me"] = [200, { tags: ["normal", "test_user"] }];
  expect((await onlyTestAccount("t", base)()).name).toBe("mercado-pago");
  answers["GET /users/me"] = [200, { tags: ["normal"] }];
  const real = onlyTestAccount("t", base);
  expect((await real()).name).toBe("simulation");
  expect((await real()).name).toBe("simulation");
  expect(received).toHaveLength(2);

  answers["GET /users/me"] = [500, {}];
  const later = onlyTestAccount("t", base);
  await expect(later()).rejects.toThrow("Mercado Pago answered 500");
  answers["GET /users/me"] = [200, { tags: ["test_user"] }];
  expect((await later()).name).toBe("mercado-pago");
});

test("Resend gets the email with its key", async () => {
  answers["POST /emails"] = [200, { id: "e" }];
  await resend("t", "Romantize <a@b.c>", base)({ key: "k", to: "x@y.z", subject: "s", html: "h", text: "t" });
  expect(received[0]?.headers).toMatchObject({ authorization: "Bearer t", "idempotency-key": "k" });
  expect(JSON.parse(received[0]?.body ?? "")).toEqual({
    from: "Romantize <a@b.c>",
    to: ["x@y.z"],
    subject: "s",
    html: "h",
    text: "t",
  });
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
  vi.useFakeTimers();
  const { id } = await simulatedGateway.createPix({ reference: "ref", cents: 8390, key: "k" });
  expect(await simulatedGateway.read(id)).toEqual({ state: "open", reference: "ref", cents: 8390 });
  vi.advanceTimersByTime(12_000);
  expect((await simulatedGateway.read(id)).state).toBe("paid");
  vi.useRealTimers();
});

test("only STORE_MODE=test turns the store on, and what has no credential is simulated", async () => {
  const { database } = await createTestDatabase();
  const site = { SITE_URL: "https://loja.test" };
  for (const env of [{}, site, { ...site, STORE_MODE: "live" }, { STORE_MODE: "test" }]) {
    expect(readStore(env, database)).toBeNull();
  }
  const store = readStore({ ...site, STORE_MODE: "test" }, database);
  expect(store).toMatchObject({ test: true, sendEmail: null, webhookSecret: null });
  expect((await store?.gateway())?.name).toBe("simulation");
  expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/MERCADO_PAGO_TOKEN, MELHOR_ENVIO_TOKEN, RESEND_KEY$/));
});
