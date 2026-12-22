import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type LabelRequest, type Labels, melhorEnvioLabels, refusalText, wasRefused } from "./carrier-labels.ts";
import type { Parcel } from "./carriers.ts";
import { ServiceError } from "./outside.ts";

// A local server that answers in the shapes that Melhor Envio documents.
let server: Server;
let labels: Labels;
let answers: Record<string, [status: number, body?: unknown]> = {};
let received: { path: string; headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const path = `${request.method} ${request.url?.replace("/api/v2/me", "")}`;
    received.push({ path, headers: request.headers, body });
    const [status, answer] = answers[path] ?? [404, {}];
    response.writeHead(status, { "content-type": "application/json" });
    response.end(answer === undefined ? undefined : JSON.stringify(answer));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  labels = melhorEnvioLabels("t", async () => "loja@romantize.test", base);
});
afterAll(() => server.close());
beforeEach(() => {
  answers = {};
  received = [];
});
const sent = () => JSON.parse(received.at(-1)?.body ?? "");

const parcel: Parcel = {
  fromCep: "88010000",
  toCep: "01310100",
  items: [{ sizeId: "s", quantity: 2, weightG: 410, lengthCm: 10, widthCm: 11, heightCm: 12, priceCents: 6990 }],
  contact: "loja@romantize.test",
};
const box = { price: "17.00", weight: "0.90", dimensions: { height: 12, width: 20, length: 21 } };
const service = { id: 1, name: "PAC", price: "17.00", custom_price: "18.90", packages: [box] };

test("the price is what the label costs, not what the customer pays, and the package is the one of the quote", async () => {
  answers["POST /shipment/calculate"] = [200, service];
  expect(await labels.quote(parcel, "1")).toEqual({
    priceCents: 1700,
    volume: { height: 12, width: 20, length: 21, weight: 0.9 },
  });
  expect(sent()).toMatchObject({ services: "1", from: { postal_code: "88010000" } });
  for (const answer of [
    { ...service, packages: [box, box] },
    { ...service, packages: undefined },
    { ...service, error: "Serviço indisponível" },
    { ...service, id: 2 },
    [],
  ]) {
    answers["POST /shipment/calculate"] = [200, answer];
    expect(await labels.quote(parcel, "1")).toBeNull();
  }
  const asked = received.length;
  expect(await labels.quote(parcel, "simulated-pac")).toBeNull();
  expect(received).toHaveLength(asked);
});

const request: LabelRequest = {
  reference: "1001",
  serviceId: "1",
  from: {
    legalName: "Romantize Ltda",
    cnpj: "11.222.333/0001-81",
    stateRegister: "",
    cep: "88010-000",
    street: "Rua das Flores",
    number: "10",
    complement: "",
    district: "Centro",
    city: "Florianópolis",
    state: "SC",
    email: "loja@romantize.test",
    whatsapp: "+55 48 93618-2576",
  },
  to: {
    name: "Ana Souza",
    email: "ana@example.com",
    whatsapp: "5511912345678",
    cpf: "52998224725",
    cep: "01310100",
    street: "Avenida Paulista",
    number: "1000",
    complement: "",
    district: "Bela Vista",
    city: "São Paulo",
    state: "SP",
  },
  volume: { height: 12, width: 20, length: 21, weight: 0.9 },
  items: [{ name: "Calma, 170 g", quantity: 2, priceCents: 6990 }],
  invoiceKey: "",
  offeredCents: 1700,
};

test("the cart gets who sends, who receives, the package, and the invoice or the declaration", async () => {
  answers["POST /cart"] = [201, { id: "9b1f", price: 17, status: "pending" }];
  expect(await labels.add(request)).toEqual({ id: "9b1f", priceCents: 1700 });
  expect(received[0]?.headers).toMatchObject({ authorization: "Bearer t", "user-agent": "Romantize (loja@romantize.test)" });
  expect(sent()).toMatchObject({
    service: 1,
    from: { company_document: "11222333000181", phone: "48936182576", postal_code: "88010000", state_abbr: "SC" },
    to: { document: "52998224725", phone: "11912345678", address: "Avenida Paulista", postal_code: "01310100" },
    products: [{ name: "Calma, 170 g", quantity: "2", unitary_value: "69.90" }],
    volumes: [request.volume],
    options: { insurance_value: 139.8, non_commercial: true },
  });
  expect(sent().from).not.toHaveProperty("state_register");
  expect(sent().options).not.toHaveProperty("invoice");

  const from = { ...request.from, stateRegister: "123456789" };
  await labels.add({ ...request, from, invoiceKey: "4".repeat(44) });
  expect(sent()).toMatchObject({
    from: { state_register: "123456789" },
    options: { non_commercial: false, invoice: { key: "4".repeat(44) } },
  });
  answers["POST /cart"] = [201, { price: 17 }];
  await expect(labels.add(request)).rejects.toThrow("no_label");
});

test("paying, generating, canceling and removing name one label", async () => {
  answers = {
    "POST /shipment/checkout": [200, { purchase: { status: "paid" } }],
    "POST /shipment/generate": [200, { "9b1f": { status: true } }],
    "POST /shipment/cancel": [200, { "9b1f": { canceled: true } }],
    "DELETE /cart/9b1f": [204],
  };
  await labels.pay("9b1f");
  expect(sent()).toEqual({ orders: ["9b1f"] });
  await labels.generate("9b1f");
  expect(sent()).toEqual({ orders: ["9b1f"] });
  await labels.cancel("9b1f");
  expect(sent()).toMatchObject({ order: { id: "9b1f", reason_id: "2" } });
  await labels.remove("9b1f");
  expect(received).toHaveLength(4);
});

test.each([
  ["pending", "cart"],
  ["released", "paid"],
  ["generated", "ready"],
  ["received", "ready"],
  ["posted", "posted"],
  ["delivered", "delivered"],
  ["undelivered", "undelivered"],
  ["canceled", "canceled"],
  ["cancelled", "canceled"],
  ["expired", "canceled"],
  ["something new", "unknown"],
])("a label in %s is %s", async (status, state) => {
  answers["POST /shipment/tracking"] = [200, { a: { id: "a", status, tracking: null } }];
  const found = await labels.read(["a", "b"]);
  expect(found.get("a")).toEqual({ state, tracking: "", problem: "" });
  expect(found.get("b")?.state).toBe("gone");
});

test("a stopped parcel stays where it was, and says why", async () => {
  answers["POST /shipment/tracking"] = [200, { a: { status: "paused", tracking: "BR1" } }];
  expect((await labels.read(["a"])).get("a")).toEqual({
    state: "ready",
    tracking: "BR1",
    problem: "A entrega está pausada na transportadora.",
  });
});

test("the file opens by its own address, and when there is none by the page that asks for the login", async () => {
  answers["GET /imprimir/pdf/a"] = [200, ["https://files.test/a.pdf"]];
  expect(await labels.file("a")).toBe("https://files.test/a.pdf");
  answers["GET /imprimir/pdf/a"] = [422, { error: "Transportadora sem arquivo" }];
  answers["POST /shipment/print"] = [200, { url: "https://sandbox.test/imprimir/a" }];
  expect(await labels.file("a")).toBe("https://sandbox.test/imprimir/a");
  expect(sent()).toEqual({ orders: ["a"], mode: "private" });
  answers["POST /shipment/print"] = [200, { url: "javascript:alert(1)" }];
  await expect(labels.file("a")).rejects.toThrow("no_file");
});

test("a refusal keeps its words apart from the log, and trouble of the service is not one", async () => {
  answers["POST /cart"] = [422, { message: "The given data was invalid.", errors: { "to.phone": ["O telefone é inválido."] } }];
  const error = await labels.add(request).catch((failure: ServiceError) => failure as ServiceError);
  expect(wasRefused(error)).toBe(true);
  expect((error as ServiceError).message).toBe("Melhor Envio answered 422");
  expect(refusalText(error as ServiceError)).toBe("O telefone é inválido. The given data was invalid.");
  for (const status of [0, 401, 429, 500]) expect(wasRefused(new ServiceError("Melhor Envio", status))).toBe(false);
});

test("the addresses of Melhor Envio are in one place, where the store chooses between them", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const found: [string, string][] = [];
  for (const file of await readdir(new URL("../", import.meta.url), { recursive: true })) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const [address] of text.matchAll(/[\w.]*melhorenvio\.com\.br/g)) found.push([file, address]);
  }
  expect(found).toEqual([
    ["store/carriers.ts", "sandbox.melhorenvio.com.br"],
    ["store/carriers.ts", "melhorenvio.com.br"],
  ]);
});
