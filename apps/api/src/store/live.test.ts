import { beforeEach, describe, expect, test, vi } from "vitest";
import { readCatalog } from "../catalog.ts";
import { warnOfAccess } from "./access.ts";
import { orderKinds, tokenEnd } from "./opening.ts";
import { sendEmails } from "./outbox.ts";
import { createTestStore } from "./store.testing.ts";
import { readStore } from "./store.ts";

const none = { test: false, real: false };
const real = { test: false, real: true };
const complete = {
  STORE_MODE: "live",
  SITE_URL: "https://romantize.com",
  AUTH_SECRET: "s".repeat(32),
  MERCADO_PAGO_TOKEN: "APP_USR-secret-1",
  MERCADO_PAGO_PUBLIC_KEY: "public",
  MERCADO_PAGO_WEBHOOK_SECRET: "secret-2",
  MELHOR_ENVIO_TOKEN: "secret-3",
  RESEND_KEY: "secret-4",
  EMAIL_FROM: "Romantize <loja@romantize.com>",
};

let logs: string[] = [];
let calls: { url: string; body: Record<string, unknown> }[] = [];
/** What each address answers. Anything else gets a 404. */
let answers: Record<string, [status: number, body: unknown]> = {};
beforeEach(() => {
  [logs, calls, answers] = [[], [], {}];
  for (const kind of ["log", "warn", "error"] as const) {
    vi.spyOn(console, kind).mockImplementation((...parts) => void logs.push(parts.join(" ")));
  }
  vi.stubGlobal("fetch", async (url: string, { body }: { body?: string }) => {
    calls.push({ url, body: JSON.parse(body ?? "null") });
    const [status, answer] = answers[url] ?? [404, {}];
    return new Response(JSON.stringify(answer), { status });
  });
  return () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  };
});

const me = "https://api.mercadopago.com/users/me";
const orders = "https://api.mercadopago.com/v1/orders";
const pix = (ticket_url: string) => ({
  id: "ORD01",
  transactions: { payments: [{ payment_method: { qr_code: "000201", ticket_url } }] },
});

describe("what turns selling on", () => {
  test("everything, at romantize.com", async () => {
    const { database } = await createTestStore();
    const store = readStore(complete, database, none);
    expect(store).toMatchObject({ test: false, sells: true, cards: { publicKey: "public" }, webhookSecret: "secret-2" });
    expect(logs).toEqual(["the store is on, and charges for real"]);
  });

  test.each([
    ["SITE_URL", "https://beta.romantize.com"],
    ["SITE_URL", "http://romantize.com"],
    ["AUTH_SECRET", ""],
    ["MERCADO_PAGO_TOKEN", ""],
    ["MERCADO_PAGO_TOKEN", "TEST-secret"],
    ["MERCADO_PAGO_PUBLIC_KEY", ""],
    ["MERCADO_PAGO_PUBLIC_KEY", "TEST-secret"],
    ["MERCADO_PAGO_WEBHOOK_SECRET", ""],
    ["MELHOR_ENVIO_TOKEN", ""],
    ["RESEND_KEY", ""],
    ["EMAIL_FROM", ""],
    ["EMAIL_FROM", "Romantize <onboarding@resend.dev>"],
  ])("with %s as %j nothing new is sold, and the log says what is missing", async (name, value) => {
    const { database } = await createTestStore();
    const store = readStore({ ...complete, [name]: value }, database, none);
    expect(store).toMatchObject({ test: false, sells: false });
    expect(logs.join("\n")).toContain(name);
    expect(logs.join("\n")).not.toContain("secret");
    expect((await readCatalog(database, store)).store).toMatchObject({ selling: false, open: true, cards: null });
  });

  test("a test key offers no card, even to an order that already waits", async () => {
    const { database } = await createTestStore();
    expect(readStore({ ...complete, MERCADO_PAGO_PUBLIC_KEY: "TEST-secret" }, database, real)).toMatchObject({ cards: null });
    expect(readStore({ ...complete, MERCADO_PAGO_PUBLIC_KEY: "APP_USR-secret" }, database, none)).toMatchObject({ sells: true });
  });

  test("a missing credential fails, and is never simulated", async () => {
    const { database } = await createTestStore();
    const store = readStore({ STORE_MODE: "live", SITE_URL: "https://romantize.com" }, database, none);
    await expect(store?.gateway()).rejects.toThrow("no_credential");
    await expect(store?.labels.quote({} as never, "1")).rejects.toThrow("no_credential");
    await expect(store?.quoteShipping({} as never)).rejects.toThrow("no_credential");
    expect(store).toMatchObject({ cards: null, sendEmail: null });
  });

  test("away from romantize.com no credential is used", async () => {
    const { database } = await createTestStore();
    const store = readStore({ ...complete, SITE_URL: "https://beta.romantize.com" }, database, real);
    await expect(store?.gateway()).rejects.toThrow("no_credential");
    expect(store).toMatchObject({ cards: null, sendEmail: null });
    expect(calls).toEqual([]);
  });
});

describe("one kind of orders", () => {
  test.each([
    [{ ...complete }, { test: true, real: false }],
    [{ ...complete }, { test: true, real: true }],
    [{ ...complete, STORE_MODE: "test" }, real],
    [{ ...complete, STORE_MODE: "" }, real],
    [{ ...complete, RESEND_KEY: "" }, real],
  ])("%# is the real store, which sells nothing new", async (env, kinds) => {
    const { database } = await createTestStore();
    expect(readStore(env, database, kinds)).toMatchObject({ test: false, sells: false });
  });

  test.each([undefined, "", "romantize.com"])("a real order is served even with SITE_URL as %j", async (SITE_URL) => {
    const { database } = await createTestStore();
    const store = readStore({ ...complete, SITE_URL }, database, real);
    expect(store).toMatchObject({ test: false, sells: false, siteUrl: "https://romantize.com", sendEmail: null });
  });

  test("a label begun in test is not paid by the real store", async () => {
    const shop = await createTestStore();
    const { number } = await shop.paidOrder();
    const { priceCents } = (await (await shop.team(number, "label")).json()) as { priceCents: number };
    shop.labels.refuses.pay = "sem saldo";
    await shop.team(number, "label", { priceCents });
    shop.labels.refuses = {};
    expect(await shop.count("shipments")).toBe(1);
    shop.store.test = false;
    expect((await shop.team(number, "label", { priceCents })).status).toBe(409);
    expect(shop.labels.paid).toEqual([]);
    shop.store.test = true;
  });

  test("the database says which ones it has", async () => {
    const shop = await createTestStore({ test: false });
    expect(await orderKinds(shop.database)).toEqual(none);
    await shop.order();
    expect(await orderKinds(shop.database)).toEqual(real);
  });

  test("a customer who paid keeps the order, and the team can still cancel and refund it", async () => {
    const shop = await createTestStore({ test: false });
    const access = await shop.paidOrder();
    shop.store.sells = false;
    expect((await shop.show(access)).status).toBe("paid");
    await shop.teamOrder(access.number, "cancel", { stage: "paid" });
    expect(await shop.count("refunds")).toBe(1);
    expect((await shop.teamList("show=done")).orders).toHaveLength(1);
    expect((await shop.post("/orders", shop.form())).status).toBe(409);
    shop.store.sells = true;
  });

  test("an order of the other kind gets no Pix, no card and no label", async () => {
    const shop = await createTestStore();
    const [waiting, paid] = [await shop.order(), await shop.paidOrder()];
    await shop.database.query("UPDATE payments SET status = 'closed' WHERE status = 'open'");
    shop.store.test = false;
    const { requests, charges } = shop.gateway;
    const before = requests.length;
    const again = await shop.post(`/orders/${waiting.number}/payment`, {}, { "x-order-key": waiting.key });
    expect(again.status).toBe(503);
    expect((await shop.pay(waiting)).status).toBe(503);
    expect([requests.length, charges.length]).toEqual([before, 0]);
    expect((await shop.team(paid.number, "label")).status).toBe(409);
    shop.store.test = true;
  });
});

describe("a payment for real", () => {
  const store = async () => readStore(complete, (await createTestStore()).database, none);
  const request = { reference: "ref", cents: 8390, key: "k", payer: { name: " Ana Maria Souza ", email: "a@b.c", cpf: "52998224725" } };

  test("goes with the customer's name, email and CPF", async () => {
    answers = { [me]: [200, { id: 1, tags: [] }], [orders]: [201, pix("https://www.mercadopago.com.br/t")] };
    const gateway = await (await store())?.gateway();
    await gateway?.createPix(request);
    const identification = { type: "CPF", number: "52998224725" };
    expect(calls[1]?.body.payer).toEqual({ email: "a@b.c", first_name: "Ana", last_name: "Maria Souza", identification });
    await gateway?.createPix({ ...request, payer: { ...request.payer, name: "Ana" } });
    expect(calls[2]?.body.payer).toEqual({ email: "a@b.c", first_name: "Ana", identification });
    await gateway?.chargeCard({ ...request, token: "t", method: "visa", type: "credit_card", installments: 1 });
    expect(calls[3]?.body.payer).toMatchObject({ email: "a@b.c", identification });
  });

  test.each([
    ["a test account", [200, { tags: ["test_user"] }], "test_account"],
    ["an account that cannot be read", [500, {}], "500"],
    ["an answer that does not say whose it is", [200, {}], "unknown_account"],
  ] as const)("is refused with %s, and nothing is simulated", async (_, answer, why) => {
    answers = { [me]: [...answer] };
    const live = await store();
    await expect(live?.gateway()).rejects.toThrow(why);
    // It is asked again, so putting it right does not need a restart.
    answers = { [me]: [200, { id: 1, tags: [] }] };
    expect((await live?.gateway())?.name).toBe("mercado-pago");
  });

  test("is refused when the Pix is of the sandbox", async () => {
    answers = { [me]: [200, { id: 1, tags: [] }], [orders]: [201, pix("https://www.mercadopago.com.br/sandbox/payments/1")] };
    const gateway = await (await store())?.gateway();
    await expect(gateway?.createPix(request)).rejects.toThrow("sandbox_pix");
  });

  test("quotes and labels go to the real address of Melhor Envio", async () => {
    const live = await store();
    const parcel = { fromCep: "88010000", toCep: "01310100", items: [], contact: "a@b.c" };
    await expect(live?.quoteShipping(parcel)).rejects.toThrow("404");
    await expect(live?.labels.quote(parcel, "1")).rejects.toThrow("404");
    expect(new Set(calls.map(({ url }) => url))).toEqual(new Set(["https://melhorenvio.com.br/api/v2/me/shipment/calculate"]));
  });

  test("in test they go to its sandbox, and the payer is Mercado Pago's own", async () => {
    answers = { [me]: [200, { tags: ["test_user"] }], [orders]: [201, pix("https://mp/sandbox/t")] };
    const { database } = await createTestStore();
    const inTest = readStore({ ...complete, STORE_MODE: "test", SITE_URL: "https://beta.romantize.com" }, database, none);
    const parcel = { fromCep: "88010000", toCep: "01310100", items: [], contact: "a@b.c" };
    await expect(inTest?.quoteShipping(parcel)).rejects.toThrow("404");
    await expect(inTest?.labels.quote(parcel, "1")).rejects.toThrow("404");
    await (await inTest?.gateway())?.createPix(request);
    const sandbox = "https://sandbox.melhorenvio.com.br/api/v2/me/shipment/calculate";
    expect(calls.map(({ url }) => url)).toEqual([sandbox, sandbox, me, orders]);
    expect(calls[3]?.body.payer).toEqual({ email: "test_payer@example.com", first_name: "APRO" });
  });

  test("the customer's data of an order reach the gateway", async () => {
    const shop = await createTestStore({ test: false });
    await shop.order();
    expect(shop.gateway.requests.at(-1)?.payer).toEqual({ name: "Ana Souza", email: "ana@example.com", cpf: "52998224725" });
    const card = await shop.order({ payment: "card" });
    await shop.pay(card);
    expect(shop.gateway.charges[0]?.payer.email).toBe("ana@example.com");
  });
});

describe("emails", () => {
  const outbox = async ({ database }: Awaited<ReturnType<typeof createTestStore>>) =>
    (await database.query<{ key: string; outcome: string | null; subject: string }>("SELECT key, outcome, subject FROM outbox_emails")).rows;

  test("real ones wait for the credential", async () => {
    const shop = await createTestStore({ test: false });
    await shop.order();
    await sendEmails({ ...shop.store, sendEmail: null });
    expect((await outbox(shop)).map(({ outcome }) => outcome)).toEqual([null]);
    await sendEmails(shop.store);
    expect(shop.sent).toHaveLength(1);
  });

  test("the team hears once that the access to Melhor Envio is ending", async () => {
    const shop = await createTestStore({ test: false });
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
    await warnOfAccess({ ...shop.store, labelsUntil: null });
    await warnOfAccess({ ...shop.store, labelsUntil: inDays(8) });
    expect(await outbox(shop)).toEqual([]);
    const labelsUntil = new Date("2020-03-10T12:00:00Z");
    for (const until of [labelsUntil, labelsUntil, inDays(6)]) await warnOfAccess({ ...shop.store, labelsUntil: until });
    expect(await outbox(shop)).toHaveLength(2);
    expect((await outbox(shop))[0]?.subject).toBe("O acesso ao Melhor Envio termina em 10/03/2020");
  });

  test("the end of a token is inside it, when it is there", () => {
    const token = (body: unknown) => `a.${Buffer.from(JSON.stringify(body)).toString("base64url")}.c`;
    expect(tokenEnd(token({ exp: 1_600_000_000 }))).toEqual(new Date("2020-09-13T12:26:40Z"));
    for (const other of ["", "abc", "a.b.c", token({}), token(null)]) expect(tokenEnd(other)).toBeNull();
  });
});
