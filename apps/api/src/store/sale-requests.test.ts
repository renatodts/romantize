import { randomUUID } from "node:crypto";
import type { AskedSale, BoardSale, SaleFormStart, TeamSaleDetail } from "@romantize/core";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { crmAt } from "../integration/ask.ts";
import { forgetPerson } from "../integration/contacts.ts";
import { type Answered, type Received, sendSecret, simulatedCrm, simulatedSales } from "../integration/crm.testing.ts";
import { secretKey } from "../integration/signature.ts";
import { ServiceError } from "./outside.ts";
import { completeSales } from "./purchase.ts";
import { askSalesAgain, forgetBuyers } from "./sale-requests.ts";
import { createTestStore, crmReadKey, refusal } from "./store.testing.ts";
import { eraseTestOrders } from "./test-orders.ts";

type Shop = Awaited<ReturnType<typeof createTestStore>>;
type Asked = Record<string, never> & {
  requestId: string;
  saleId: string | null;
  saleVersion: number | null;
  contact: { id: string | null; name: string | null; whatsapp: string | null; email: string | null };
  items: { variantId: string; quantity: number }[];
  received: boolean;
};
let shop: Shop;
let crm: Awaited<ReturnType<typeof simulatedCrm>>;
let sales: ReturnType<typeof simulatedSales>;
/** What the CRM says of a request, as a `sale.won` would. */
const does = (message: Received, changes: object = {}) => sales.does(message, changes);

beforeEach(async () => {
  shop = await createTestStore({ stock: 5 });
  crm = await simulatedCrm();
  sales = simulatedSales();
  crm.answer = (message) => sales.does(message);
  shop.store.crmSales = crmAt(shop.database, { url: crm.url, key: secretKey(sendSecret) as Buffer }, 300);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await crm.close();
});

const sql = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) => (await shop.database.query<T & object>(text, params)).rows;
const address = { cep: "01310-100", street: "Avenida Paulista", number: "1000", complement: "", district: "Bela Vista", city: "São Paulo", state: "SP" };
const nowhere = { cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" };
const form = (changes: object = {}) => ({
  id: randomUUID() as string,
  contactId: null,
  name: "Olga Nery",
  whatsapp: "(48) 99999-0031",
  email: "",
  cpf: "",
  ...nowhere,
  delivery: "carrier",
  shippingId: "",
  items: [{ sizeId: shop.sizeId, quantity: 2 }],
  discountCents: 1000,
  shippingCents: 3000 as number | null,
  received: false,
  totalCents: 15000,
  ...changes,
});
/** Everything that an order needs. */
const whole = (changes: object = {}) => form({ email: "Olga@Exemplo.com", cpf: "529.982.247-25", ...address, shippingId: "2", ...changes });
const answered = async (response: Response | Promise<Response>) => {
  const answer = await response;
  if (answer.status !== 200) throw new Error(await answer.text());
  return (await answer.json()) as AskedSale;
};
const create = (body: object = form()) => answered(shop.teamSale("", body));
const requests = async () => (await shop.board()).requests;
const rows = () => sql<{ state: string; in_doubt: boolean; problem: string; request: object | null; buyer: object | null }>("SELECT * FROM sale_requests ORDER BY created_at");
const round = () => askSalesAgain(shop.store, Date.now() + 60_000);
const wait = (interval: string) =>
  sql(`UPDATE sale_requests SET created_at = created_at - interval '${interval}', next_at = next_at - interval '${interval}'`);
const detail = async (id: string | null) => (await (await shop.panel.request(`/sales/${id}`)).json()) as TeamSaleDetail;
const complete = (id: string | null) => shop.teamSale(`${id}/complete`);
const buyerOf = async () => (await sql<{ buyer: Record<string, unknown> | null }>("SELECT buyer FROM won_sales"))[0]?.buyer;
const start = async (query = "") => (await (await shop.panel.request(`/sales/form?${query}`)).json()) as SaleFormStart;
const remove = (id: string) => shop.panel.request(`/sales/requests/${id}`, { method: "DELETE" });
const opened = async (sale: BoardSale) => (await (await shop.saleCall(sale.link)).json()) as { known: Record<string, unknown> | null };

describe("turned off", () => {
  test("nothing is asked or recorded, and no sale can be changed", async () => {
    await shop.taken(shop.event("sale.won", shop.won()));
    const [sale] = await shop.teamSales();
    shop.store.crmSales = null;
    const id = sale?.id ?? "";
    for (const [path, body] of [["", form()], [`${id}/change`, form({ version: 3 })], [`${id}/loss`, { id: randomUUID() }]] as const) {
      expect(await refusal(await shop.teamSale(path, body))).toEqual([409, "not_now"]);
    }
    expect([crm.received.length, await shop.count("sale_requests"), (await shop.board()).asks]).toEqual([0, 0, false]);
    expect((await detail(id)).card.can).toEqual({ edit: false, lose: false });
  });

  test("with a request that has no end: it stays in sight, is not asked again, and can be let go", async () => {
    crm.answer = 0;
    const { id } = await create();
    expect(await refusal(await remove(id))).toEqual([409, "not_now"]);
    shop.store.crmSales = null;
    await wait("4 days");
    await round();
    expect([crm.received.length, await requests()]).toMatchObject([1, [{ id, request: { state: "asking" } }]]);
    expect((await remove(id)).status).toBe(200);
    expect(await requests()).toEqual([]);
  });
});

describe("a purchase made in the panel", () => {
  test("is asked of the CRM with everything but the CPF, the address and the way to send, and is on the board", async () => {
    const body = whole();
    const { state, sale } = await create(body);
    expect(crm.received).toHaveLength(1);
    const [asked] = crm.received as [Received];
    expect(asked).toMatchObject({ id: `sale_${body.id}`, type: "sale.requested" });
    expect(asked.data).toEqual({
      requestId: body.id,
      saleId: null,
      saleVersion: null,
      contact: { id: null, name: "Olga Nery", whatsapp: "5548999990031", email: "olga@exemplo.com" },
      items: [{ variantId: shop.sizeId, quantity: 2 }],
      discountCents: 1000,
      shippingCents: 3000,
      received: false,
      receivedCents: null,
      requestedBy: "Bia",
      requestedById: "team-1",
    });
    const listed = JSON.stringify(await sql("SELECT * FROM integration_messages"));
    expect(listed).toContain(body.id);
    expect(listed).not.toMatch(/52998224725|Paulista|Olga|99999/);
    expect(state).toBe("done");
    const { card, history } = await detail(sale);
    expect(card).toMatchObject({ name: "Olga Nery", itemsCents: 13000, discountCents: 1000, shippingCents: 3000, state: "waiting", request: null, typed: null, completes: false });
    expect(history).toMatchObject([{ by: "Bia", changes: [{ field: "created" }] }]);
    expect((await shop.board()).cards).toHaveLength(1);
    expect(await rows()).toMatchObject([{ state: "done", request: null, buyer: null }]);
  });

  test("a pickup has no shipping, and what nobody typed is null", async () => {
    await create(form({ delivery: "pickup", ...address, shippingCents: 3000, totalCents: 12000, name: "", whatsapp: "", email: "a@b.com" }));
    expect(crm.received[0]?.data).toMatchObject({ shippingCents: null, contact: { name: null, whatsapp: null, email: "a@b.com" } });
    expect(await buyerOf()).toMatchObject({ pickup: true, street: "" });
  });

  test("the store can be read while the CRM answers", async () => {
    const seen: number[] = [];
    crm.answer = async (message) => {
      for (const path of ["info", "products"]) {
        seen.push((await shop.api.request(`/api/integration/${path}`, { headers: { authorization: `Bearer ${crmReadKey}` } })).status);
      }
      return does(message);
    };
    await create();
    expect(seen).toEqual([200, 200]);
  });

  test("the id of a known contact goes only while it is still who was typed", async () => {
    const contact = { id: "ct_1", version: 1, name: "Olga", whatsapp: "5548999990031", email: "o@x.com" };
    await shop.event("contact.changed", contact);
    await shop.event("contact.changed", { ...contact, id: "ct_2", whatsapp: null });
    const idFor = async (changes: object) => {
      await create(form(changes));
      return (crm.received.at(-1)?.data.contact as Asked["contact"] | undefined)?.id;
    };
    expect(await idFor({ contactId: "ct_1" })).toBe("ct_1");
    expect(await idFor({ contactId: "ct_1", whatsapp: "48999990032" })).toBeNull();
    expect(await idFor({ contactId: "ct_2", whatsapp: "", email: "o@x.com" })).toBe("ct_2");
    expect(await idFor({ contactId: "ct_2", whatsapp: "", email: "p@x.com" })).toBeNull();
    expect(await idFor({ contactId: "ct_7" })).toBeNull();
  });

  test("sent twice, also at the same time, is one sale", async () => {
    const body = form();
    const both = await Promise.all([create(body), create(body)]);
    expect(both.map(({ id }) => id)).toEqual([body.id, body.id]);
    const again = await create(body);
    expect(again).toMatchObject({ state: "done", sale: (await shop.teamSales())[0]?.id });
    expect([crm.received.length, await shop.count("won_sales"), await shop.count("sale_requests")]).toEqual([1, 1, 1]);
    expect(await refusal(await shop.teamSale("", { ...body, name: "Outra" }))).toEqual([409, "request_reused"]);
    // Repeated after the prices changed, it is still the same.
    await sql("UPDATE product_sizes SET price_cents = price_cents + 100");
    expect(await create(body)).toEqual(again);
  });

  test("a wrong form records and asks nothing", async () => {
    const wrong = async (changes: object) => refusal(await shop.teamSale("", form(changes)));
    const invalid = (fields: object) => [400, "invalid", fields];
    expect(await wrong({ items: [] })).toEqual(invalid({ items: "required" }));
    expect(await wrong({ whatsapp: "", email: "" })).toEqual(invalid({ whatsapp: "required" }));
    expect(await wrong({ whatsapp: "123", email: "x", cpf: "11111111111", cep: "1", state: "XX" })).toEqual(
      invalid({ whatsapp: "invalid", email: "invalid", cpf: "invalid", cep: "invalid", state: "invalid" }),
    );
    expect(await wrong({ items: [{ sizeId: shop.sizeId, quantity: 11 }] })).toEqual(invalid({ items: "invalid" }));
    expect(await wrong({ discountCents: 6501, totalCents: 9499 })).toEqual(invalid({ discountCents: "invalid" }));
    expect(await wrong({ id: "x" })).toEqual(invalid({ id: "invalid" }));
    expect(await wrong({ totalCents: 14999 })).toEqual([409, "price_changed"]);
    expect(await wrong({ items: [{ sizeId: shop.sizeId, quantity: 6 }], totalCents: 41000 })).toEqual([409, "sold_out"]);
    await sql("UPDATE products SET published = false");
    expect(await wrong({})).toEqual([409, "not_for_sale"]);
    expect([crm.received.length, await shop.count("sale_requests")]).toEqual([0, 0]);
  });

  test("whose money came does not look at the units that are left", async () => {
    await create(form({ items: [{ sizeId: shop.sizeId, quantity: 6 }], totalCents: 41000, received: true }));
    expect(crm.received[0]?.data).toMatchObject({ received: true, receivedCents: 41000 });
    expect((await shop.teamSales())[0]).toMatchObject({ received: true, state: "waiting", completes: false });
  });

  test("keeps the prices of the form, whichever comes first, the answer or the queue", async () => {
    crm.answer = async (message) => {
      const { body } = does(message);
      await sql("UPDATE product_sizes SET price_cents = 9900");
      await shop.taken(shop.event("sale.won", body.sale as Record<string, unknown>));
      return { body };
    };
    const { sale } = await create(whole({ received: true }));
    const { card, history } = await detail(sale);
    expect(card).toMatchObject({ itemsCents: 13000, received: true });
    expect(history).toHaveLength(1);
    expect(await rows()).toMatchObject([{ state: "done" }]);
  });
});

describe("what the team knows of who buys", () => {
  test("fills in the link, with only a part of the CPF, and the way that was chosen", async () => {
    const { sale } = await create(whole());
    const { card } = await detail(sale);
    expect((await opened(card)).known).toEqual({ ...address, cep: "01310100", cpfHint: "•••.982.247-••", delivery: "carrier", shippingId: "2" });
    expect(await (await shop.saleCall(card.link, "/quotes", { cep: "01310100" })).json()).toMatchObject({ options: [{ id: "2", priceCents: 3000 }] });
    const { items: _, ...order } = shop.form({ cpf: "", shippingId: "2", expected: { itemsCents: 13000, discountCents: 1000, shippingCents: 3000 } });
    expect((await shop.saleCall(card.link, "/order", order)).status).toBe(201);
    expect(await sql("SELECT cpf FROM orders")).toEqual([{ cpf: "52998224725" }]);
    // The order was not paid, so what is known stays.
    expect(await buyerOf()).not.toBeNull();
    await sql("SELECT 1");
    shop.gateway.last.payment.state = "paid";
    await sql("UPDATE payments SET checked_at = now() - interval '1 hour'");
    const [access] = await sql<{ number: number; key: string }>("SELECT number, access_key AS key FROM orders");
    if (access) await shop.show(access);
    expect((await sql("SELECT status FROM orders"))[0]).toEqual({ status: "paid" });
    expect(await buyerOf()).toBeNull();
  });

  test("without a CPF the link asks for it, as before", async () => {
    const { sale } = await create(form());
    const { card } = await detail(sale);
    expect((await opened(card)).known).toMatchObject({ cpfHint: "", street: "" });
    const { items: _, ...order } = shop.form({ cpf: "", expected: { itemsCents: 13000, discountCents: 1000, shippingCents: 3000 } });
    expect(await refusal(await shop.saleCall(card.link, "/order", order))).toEqual([400, "invalid", { cpf: "required" }]);
  });

  test("goes with its person, with who the sale is of, and with time", async () => {
    const { sale } = await create(whole());
    const made = sales.there.values().next().value as { id: string; version: number; contact: object };
    const { id, version, contact } = made;
    await shop.taken(shop.event("sale.won", { ...made, id, version: version + 1, contact: { ...contact, name: "Olga N. Corrigida" } }));
    expect(await buyerOf()).not.toBeNull();
    await shop.taken(shop.event("sale.won", { ...made, version: version + 2, contact: { ...contact, whatsapp: "5548999990099", email: "x@y.com" } }));
    expect(await buyerOf()).toBeNull();

    const keep = () => sql(`UPDATE won_sales SET buyer = '{"cpf":"1"}'`);
    for (const past of ["lost_at = now() - interval '31 days'", "agreed_at = now() - interval '61 days'"]) {
      await keep();
      await forgetBuyers(shop.store);
      expect(await buyerOf()).not.toBeNull();
      await sql(`UPDATE won_sales SET ${past}`);
      await forgetBuyers(shop.store);
      expect(await buyerOf()).toBeNull();
      await sql("UPDATE won_sales SET lost_at = NULL, agreed_at = now()");
    }
    await keep();
    crm.answer = 0;
    await create(form({ email: "x@y.com" }));
    await shop.database.transaction((queries) => forgetPerson(queries, "x@y.com", true));
    expect([await buyerOf(), await shop.count("sale_requests"), (await detail(sale)).card.erased]).toEqual([null, 0, true]);
  });

  test("goes from a sale whose money came too, when its person is erased", async () => {
    await create(form({ email: "x@y.com", cpf: "52998224725", received: true }));
    expect(await buyerOf()).not.toBeNull();
    await shop.database.transaction((queries) => forgetPerson(queries, "x@y.com", true));
    expect(await buyerOf()).toBeNull();
  });

  test("is erased with the test sales", async () => {
    await create(whole());
    crm.answer = 0;
    await create(form());
    await eraseTestOrders(shop.database);
    expect([await shop.count("sale_requests"), await shop.count("won_sales")]).toEqual([0, 0]);
  });
});

describe("a purchase whose money came, with everything", () => {
  test("becomes a paid order at once, by the way that was chosen, and once", async () => {
    const { sale } = await create(whole({ received: true }));
    expect((await detail(sale)).card.completes).toBe(true);
    const [first, second] = await Promise.all([complete(sale), complete(sale)]);
    expect(await first?.json()).toEqual(await second?.json());
    await completeSales(shop.store);
    expect(await shop.count("orders")).toBe(1);
    const [order] = await shop.teamList("show=crm");
    expect(order).toMatchObject({ column: "paid", totalCents: 15000, name: "Olga Nery", email: "olga@exemplo.com" });
    expect(await sql("SELECT cpf, shipping_service, shipping_cents, paid_by IS NOT NULL AS paid, street FROM orders")).toEqual([
      { cpf: "52998224725", shipping_service: "2", shipping_cents: 3000, paid: true, street: "Avenida Paulista" },
    ]);
    expect(await buyerOf()).toBeNull();
    expect(await sql("SELECT recipient FROM outbox_emails WHERE recipient = 'olga@exemplo.com'")).toHaveLength(1);
  });

  test("is made by the job when the page is gone, also as a pickup", async () => {
    await create(whole({ received: true, delivery: "pickup", totalCents: 12000 }));
    await completeSales(shop.store);
    expect(await shop.count("orders")).toBe(0);
    await sql("UPDATE won_sales SET complete_at = now()");
    await completeSales(shop.store);
    expect(await sql("SELECT pickup, total_cents FROM orders")).toEqual([{ pickup: true, total_cents: 12000 }]);
  });

  test("waits for the carriers for an hour, and then for the link", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const quotes = shop.store.quoteShipping;
    const { ServiceError } = await import("./outside.ts");
    shop.store.quoteShipping = async () => {
      throw new ServiceError("Melhor Envio", 0);
    };
    const { sale } = await create(whole({ received: true }));
    expect(await refusal(await complete(sale))).toEqual([503, "unavailable"]);
    expect((await detail(sale)).card).toMatchObject({ column: "customer", completes: true });
    await sql(`UPDATE won_sales SET complete_at = now(), buyer = jsonb_set(buyer, '{until}', '"2020-01-01T00:00:00Z"')`);
    await completeSales(shop.store);
    shop.store.quoteShipping = quotes;
    const { card } = await detail(sale);
    expect(card.completes).toBe(false);
    expect((await opened(card)).known).toMatchObject({ street: "Avenida Paulista" });
    expect(await refusal(await complete(sale))).toEqual([409, "not_now"]);
  });

  test("with something missing waits for the customer, and nothing makes its order", async () => {
    for (const lacks of [{ number: "" }, { cpf: "" }, { email: "" }, { name: "" }]) {
      const { sale } = await create(whole({ received: true, ...lacks }));
      expect((await detail(sale)).card.completes).toBe(false);
      expect(await refusal(await complete(sale))).toEqual([409, "not_now"]);
    }
  });

  test("a sale that somebody else says was received is never completed by itself", async () => {
    const { sale } = await create(whole());
    await shop.teamSale(`${sale}/received`);
    expect(await refusal(await complete(sale))).toEqual([409, "not_now"]);
  });
});

describe("the CRM has another contact", () => {
  const as = (contact: object) => {
    crm.answer = (message) => does(message, { contact: { id: "ct_9", name: "Olga Nery", whatsapp: "5548999990031", email: "olga@exemplo.com", ...contact } });
  };

  test("nothing of the buyer is used until somebody says that they are the same", async () => {
    as({ name: "Pedro Nery" });
    const { sale } = await create(whole({ received: true }));
    const { card } = await detail(sale);
    expect(card).toMatchObject({ alert: true, completes: false, typed: { name: "Olga Nery", whatsapp: "5548999990031", email: "olga@exemplo.com" } });
    expect((await opened(card)).known).toBeNull();
    expect(await refusal(await complete(sale))).toEqual([409, "not_now"]);
    const { items: _, ...order } = shop.form({ cpf: "", expected: {} });
    expect(await refusal(await shop.saleCall(card.link, "/order", order))).toEqual([400, "invalid", { cpf: "required" }]);
    expect((await shop.teamSale(`${sale}/same`, { same: true })).status).toBe(200);
    expect(await sql("SELECT name, cpf FROM orders")).toEqual([{ name: "Pedro Nery", cpf: "52998224725" }]);
  });

  test("or erases it when they are not", async () => {
    as({ whatsapp: "5548999990032" });
    const { sale } = await create(whole());
    expect((await (await shop.teamSale(`${sale}/same`, { same: false })).json()) as object).toMatchObject({ card: { typed: null, alert: false } });
    expect(await buyerOf()).toBeNull();
    expect(await refusal(await shop.teamSale(`${sale}/same`, { same: true }))).toEqual([409, "not_now"]);
  });

  test.each([
    ["another case, accents and a longer name", { name: "OLGÁ Maria da Silva" }, false],
    ["another email", { email: "outra@exemplo.com" }, true],
  ])("%s", async (_, contact, isOther) => {
    as(contact);
    const { sale } = await create(whole());
    expect((await detail(sale)).card.typed !== null).toBe(isOther);
  });

  test("the number without its ninth digit is the same one", async () => {
    as({ whatsapp: "554832345678", email: null });
    const { sale } = await create(form({ whatsapp: "48932345678" }));
    expect((await detail(sale)).card.typed).toBeNull();
  });

  test("what was not typed is no difference", async () => {
    as({ name: "Pedro", email: "pedro@x.com" });
    const { sale } = await create(form({ name: "" }));
    expect((await detail(sale)).card.typed).toBeNull();
  });
});

describe("a CRM that does not answer", () => {
  test.each<[string, Answered, boolean]>([
    ["silence", 0, true],
    ["500", 500, true],
    ["a sale that cannot be read", { body: { sale: { id: "x" } } }, true],
    ["429", { status: 429, body: { error: "rate_limited" } }, false],
    ["503", { status: 503, body: { error: "store_off" } }, false],
  ])("%s keeps the purchase on the board, to be asked again as it was", async (_, answer, inDoubt) => {
    crm.answer = answer;
    const body = whole();
    expect(await create(body)).toMatchObject({ state: "waiting", sale: null });
    const [card] = await requests();
    expect(card).toMatchObject({ id: body.id, name: "Olga Nery", itemsCents: 13000, alert: false, request: { state: "asking", inDoubt, by: "Bia" } });
    expect((await shop.board()).counts.customer).toBe(1);
    expect((await remove(body.id)).status).toBe(inDoubt ? 409 : 200);
  });

  test("is asked with the same id and time, 30 seconds, 1, 2, 4... minutes later", async () => {
    crm.answer = 0;
    await create();
    await round();
    expect(crm.received).toHaveLength(1);
    const left = async () => Math.round((await sql<{ s: number }>("SELECT extract(epoch FROM next_at - now())::float8 AS s FROM sale_requests"))[0]?.s ?? 0);
    const steps: number[] = [await left()];
    for (let i = 0; i < 3; i++) {
      await sql("UPDATE sale_requests SET next_at = now()");
      await Promise.all([round(), round()]);
      steps.push(await left());
    }
    expect(steps).toEqual([30, 60, 120, 240]);
    await sql("UPDATE sale_requests SET next_at = now(), attempts = 40");
    await round();
    expect(await left()).toBe(3600);
    expect(crm.received).toHaveLength(5);
    expect(new Set(crm.received.map(({ timestamp, data }) => JSON.stringify([timestamp, data]))).size).toBe(1);
    crm.answer = does;
    await sql("UPDATE sale_requests SET next_at = now()");
    await round();
    expect([await requests(), (await shop.teamSales()).length]).toEqual([[], 1]);
  });

  test("the sale that comes by the queue finishes it", async () => {
    crm.answer = (message) => {
      does(message);
      return 0;
    };
    const { id } = await create(whole());
    await shop.taken(shop.event("sale.won", sales.there.get(id) ?? {}));
    expect(await requests()).toEqual([]);
    expect(await buyerOf()).toMatchObject({ street: "Avenida Paulista" });
  });

  test("after 3 days it turns red, can be asked again, and is let go only by a person", async () => {
    crm.answer = 0;
    const { id } = await create();
    await wait("4 days");
    await round();
    expect(crm.received).toHaveLength(1);
    expect(await requests()).toMatchObject([{ alert: true, request: { state: "refused", problem: "no_answer", inDoubt: true } }]);
    expect((await shop.board()).problems).toBe(1);
    expect((await start(`request=${id}`)) as unknown).toMatchObject({ error: { code: "not_found" } });
    expect(await refusal(await shop.teamSale("", form({ replaces: id })))).toEqual([409, "not_now"]);
    const retry = () => answered(shop.teamSale(`requests/${id}/retry`));
    expect(await retry()).toMatchObject({ state: "waiting" });
    crm.answer = does;
    await sql("UPDATE sale_requests SET state = 'refused'");
    expect(await retry()).toMatchObject({ state: "done" });
    expect([(await shop.teamSales()).length, new Set(crm.received.map(({ data }) => data.requestId)).size]).toEqual([1, 1]);
  });
});

describe("a CRM that refuses", () => {
  test.each<[string, Answered, string, string]>([
    ["422", { status: 422, body: { error: "discount_too_high", message: "O desconto passa do limite." } }, "discount_too_high", "O desconto passa do limite."],
    ["400", 400, "status_400", ""],
    ["401", { status: 401, body: { error: "no_secret" } }, "status_401", ""],
    ["404", 404, "status_404", ""],
    ["413", 413, "status_413", ""],
    ["another address", 302, "status_302", ""],
    ["200 without a sale", { body: {} }, "not_ready", ""],
  ])("%s at the click keeps nothing, and says why", async (_, answer, problem, said) => {
    crm.answer = answer;
    const body = form();
    expect(await create(body)).toEqual({ state: "refused", kept: false, id: body.id, sale: null, problem, said });
    expect(await shop.count("sale_requests")).toBe(0);
    // The same form, corrected or not, may be sent again.
    crm.answer = does;
    expect(await create(body)).toMatchObject({ state: "done" });
  });

  test("in a retry it stays, red, and the form that corrects it takes its place", async () => {
    crm.answer = 503;
    const { id } = await create(whole());
    crm.answer = { body: {} };
    await sql("UPDATE sale_requests SET next_at = now()");
    await round();
    expect(await requests()).toMatchObject([{ alert: true, request: { state: "refused", problem: "not_ready", inDoubt: false } }]);
    const { known } = await start(`request=${id}`);
    expect(known).toMatchObject({ name: "Olga Nery", cpf: "52998224725", street: "Avenida Paulista", shippingId: "2", shippingCents: 3000, discountCents: 1000 });
    crm.answer = { status: 422, body: { error: "invalid", message: "Não deu." } };
    const second = await create(whole({ replaces: id }));
    expect(second).toMatchObject({ state: "refused", kept: true, said: "Não deu." });
    expect(await requests()).toMatchObject([{ id: second.id, alert: true }]);
    crm.answer = does;
    expect(await create(whole({ replaces: second.id }))).toMatchObject({ state: "done" });
    expect([await requests(), (await shop.teamSales()).length]).toEqual([[], 1]);
  });

  test("after silence only a refusal of the request itself ends it", async () => {
    crm.answer = 0;
    await create();
    for (const answer of [401, 404, { body: {} }, 503] as Answered[]) {
      crm.answer = answer;
      await sql("UPDATE sale_requests SET next_at = now()");
      await round();
      expect(await rows()).toMatchObject([{ state: "asking", in_doubt: true }]);
    }
    crm.answer = { status: 422, body: { error: "ambiguous_contact", message: "Dois contatos." } };
    await sql("UPDATE sale_requests SET next_at = now()");
    await round();
    expect(await requests()).toMatchObject([{ request: { state: "refused", said: "Dois contatos.", inDoubt: false } }]);
    expect((await remove((await requests())[0]?.id ?? "")).status).toBe(200);
  });
});

describe("a sale that is changed", () => {
  const ana = { id: "ct_1", name: "Ana Souza", whatsapp: "5548999990031", email: null };
  const won = async (changes: object = {}) => {
    await shop.taken(shop.event("sale.won", shop.won({ contact: ana, ...changes })));
    return (await shop.teamSales())[0] as BoardSale;
  };
  const edit = (changes: object = {}) => form({ version: 3, name: "Ana Souza", discountCents: 500, totalCents: 15500, ...changes });
  const change = (id: string, body: object = edit()) => shop.teamSale(`${id}/change`, body);

  test("sends what it was on the screen, keeps the contact of the CRM, and the prices that were agreed", async () => {
    const { id, can, version, linkUntil } = await won();
    expect([can, version]).toEqual([{ edit: true, lose: true }, 3]);
    await sql("UPDATE product_sizes SET price_cents = 9900");
    await sql("UPDATE won_sales SET agreed_at = now() - interval '5 days'");
    const other = await shop.size("calma", "100 g");
    const { candles, known } = await start(`sale=${id}`);
    expect(known).toMatchObject({ name: "Ana Souza", version: 3, items: [{ sizeId: shop.sizeId, priceCents: 6500 }], delivery: "carrier" });
    expect([shop.sizeId, other].map((size) => candles.find(({ sizeId }) => sizeId === size)?.priceCents)).toEqual([6500, 9900]);
    const items = [{ sizeId: shop.sizeId, quantity: 2 }, { sizeId: other, quantity: 1 }];
    const body = edit({ items, name: "Outro", whatsapp: "48999990099", email: "Ana@X.com", cpf: "52998224725", totalCents: 25400 });
    expect(await answered(change(id, body))).toMatchObject({ state: "done", sale: id });
    expect(crm.received[0]?.data).toMatchObject({
      saleId: "deal_88",
      saleVersion: 3,
      contact: { name: "Ana Souza", whatsapp: "5548999990031", email: "ana@x.com" },
      discountCents: 500,
      received: false,
    });
    const { card, history } = await detail(id);
    expect(card).toMatchObject({ version: 4, itemsCents: 22900, discountCents: 500, shippingCents: 3000 });
    expect(Date.parse(card.linkUntil)).toBeGreaterThan(Date.parse(linkUntil) - 60_000);
    expect(history).toMatchObject([{ changes: [{ field: "edited" }] }]);
    expect(await buyerOf()).toMatchObject({ cpf: "52998224725" });
  });

  test("with an expired link has the prices of now, and is renewed also without a change", async () => {
    const { id } = await won({ discountCents: 500, shippingCents: 3000, items: [{ variantId: shop.sizeId, quantity: 2 }] });
    await sql("UPDATE product_sizes SET price_cents = 9900");
    await sql("UPDATE won_sales SET agreed_at = now() - interval '31 days'");
    expect((await start(`sale=${id}`)).candles.find(({ sizeId }) => sizeId === shop.sizeId)?.priceCents).toBe(9900);
    expect(await refusal(await change(id))).toEqual([409, "price_changed"]);
    await answered(change(id, edit({ totalCents: 22300 })));
    expect((await detail(id)).card).toMatchObject({ problem: null, itemsCents: 19800 });
  });

  test("is not refused for the units that are left, but only takes candles that the site sells", async () => {
    const { id } = await won();
    await sql("UPDATE product_sizes SET stock = 0");
    expect(await answered(change(id))).toMatchObject({ state: "done" });
    const other = await shop.size("calma", "100 g");
    await sql("UPDATE product_sizes SET weight_g = NULL WHERE id = $1", [other]);
    const items = [{ sizeId: other, quantity: 1 }];
    expect(await refusal(await change(id, edit({ version: 4, items, totalCents: 7500 })))).toEqual([409, "not_for_sale"]);
  });

  test("changed there meanwhile: nothing is saved, and the reason is told", async () => {
    const { id } = await won();
    crm.answer = { status: 422, body: { error: "sale_changed", message: "A venda mudou." } };
    expect(await answered(change(id))).toMatchObject({ state: "refused", kept: false, problem: "sale_changed", said: "A venda mudou." });
    expect((await detail(id)).card).toMatchObject({ request: null, discountCents: 0 });
  });

  test("only one that waits, that nobody paid, and with nothing else on its way", async () => {
    const { id } = await won();
    crm.answer = 0;
    expect(await answered(change(id))).toMatchObject({ state: "waiting" });
    expect((await detail(id)).card).toMatchObject({ can: { edit: false, lose: false }, request: { kind: "change", state: "asking" } });
    for (const response of [change(id), shop.teamSale(`${id}/loss`, { id: randomUUID() }), shop.teamSale(`${id}/received`)]) {
      expect(await refusal(await response)).toEqual([409, "crm_waiting"]);
    }
    expect((await remove((await detail(id)).card.request?.id ?? "")).status).toBe(200);
    await shop.teamSale(`${id}/received`);
    expect((await detail(id)).card.can).toEqual({ edit: false, lose: true });
    expect(await refusal(await change(id))).toEqual([409, "not_now"]);
    expect(await refusal(await shop.panel.request(`/sales/form?sale=${id}`))).toEqual([409, "not_now"]);
  });

  test("is not asked again once its customer is paying", async () => {
    const { id, link } = await won();
    crm.answer = 0;
    await answered(change(id));
    const { items: _, ...order } = shop.form({ expected: { itemsCents: 6500, discountCents: 0, shippingCents: 1890 } });
    expect((await shop.saleCall(link, "/order", order)).status).toBe(201);
    await wait("1 minute");
    await round();
    expect([crm.received.length, await rows()]).toMatchObject([1, [{ state: "refused", problem: "ordered" }]]);
  });

  test("refused in a retry says so on the card, until somebody sees it or asks for something else", async () => {
    const { id } = await won();
    crm.answer = 503;
    await answered(change(id));
    crm.answer = { status: 422, body: { error: "sale_not_won", message: "A venda foi perdida." } };
    await wait("1 minute");
    await round();
    expect((await detail(id)).card).toMatchObject({ alert: true, can: { edit: true }, request: { state: "refused", said: "A venda foi perdida." } });
    expect((await shop.board()).problems).toBe(1);
    crm.answer = does;
    await answered(change(id));
    expect((await detail(id)).card).toMatchObject({ alert: false, request: null });
  });
});

describe("a customer who gave up", () => {
  const won = async (changes: Record<string, unknown> = {}) => {
    await shop.taken(shop.event("sale.won", shop.won(changes)));
    return ((await shop.teamSales())[0] as BoardSale).id;
  };
  const lose = (id: string, body: object = { id: randomUUID() }) => shop.teamSale(`${id}/loss`, body);
  const lost = (version = 4) => shop.taken(shop.event("sale.lost", { id: "deal_88", version }));

  test("is told to the CRM, and the sale leaves with its answer", async () => {
    const id = await won();
    const body = { id: randomUUID() };
    expect(await answered(lose(id, body))).toMatchObject({ state: "done" });
    expect(await answered(lose(id, body))).toMatchObject({ state: "done" });
    expect(crm.received).toMatchObject([{ type: "sale.loss_requested", data: { requestId: body.id, saleId: "deal_88", requestedBy: "Bia", requestedById: "team-1" } }]);
    expect((await detail(id)).card).toMatchObject({ column: "customer", request: { kind: "lose", state: "told" }, can: { edit: false, lose: false } });
    await lost();
    expect((await detail(id)).card).toMatchObject({ column: null, state: "canceled", request: null });
    expect((await detail(id)).history).toMatchObject([{ by: "Bia", changes: [{ field: "givenUp" }] }]);
  });

  test("`sale.lost` before the answer ends it, once", async () => {
    crm.answer = async () => {
      await lost();
      return { body: { applied: true } };
    };
    const id = await won();
    await answered(lose(id));
    expect(await rows()).toMatchObject([{ state: "done" }]);
    expect((await detail(id)).history).toHaveLength(1);
  });

  test("is waited for an hour, and never asked again", async () => {
    const id = await won();
    await answered(lose(id));
    await wait("59 minutes");
    await round();
    expect((await detail(id)).card.request).not.toBeNull();
    await wait("2 minutes");
    await round();
    expect([(await detail(id)).card.request, crm.received.length]).toEqual([null, 1]);
  });

  test("a sale that changes while nobody answers is not given up", async () => {
    const id = await won();
    crm.answer = 0;
    await answered(lose(id));
    await shop.taken(shop.event("sale.won", shop.won({ version: 4, contact: { id: "ct_1", name: "Ana S.", whatsapp: "5548936182576" } })));
    expect((await detail(id)).card.request).toMatchObject({ state: "asking" });
    await shop.taken(shop.event("sale.won", shop.won({ version: 5, discountCents: 700 })));
    expect((await detail(id)).card.request).toMatchObject({ state: "refused", problem: "sale_changed" });
    await wait("1 hour");
    await round();
    expect(crm.received).toHaveLength(1);
  });

  test("a sale that is won again is no longer given up", async () => {
    const id = await won();
    await answered(lose(id));
    await shop.taken(shop.event("sale.won", shop.won({ version: 5, discountCents: 700 })));
    expect((await detail(id)).card.request).toBeNull();
  });

  test("when its money came, waits for it to go back", async () => {
    const id = await won({ received: true, receivedCents: 6500 });
    await answered(lose(id));
    await lost();
    expect((await detail(id)).card).toMatchObject({ column: "canceling", problem: "refund_due" });
  });

  test("an order that was paid is not given up", async () => {
    const id = await won();
    crm.answer = { status: 422, body: { error: "sale_already_paid", message: "A venda tem pedido pago." } };
    expect(await answered(lose(id))).toMatchObject({ state: "refused", said: "A venda tem pedido pago." });
    expect(await shop.count("sale_requests")).toBe(0);
  });
});

test("the board and the list have what waits, in the filters where a sale would be", async () => {
  crm.answer = 503;
  await create(form({ email: "olga@x.com" }));
  const counts = async (show: string) => (await shop.board(show)).requests.length;
  expect(await Promise.all(["all", "crm", "problem", "site", "pickup"].map(counts))).toEqual([1, 1, 0, 0, 0]);
  await sql("UPDATE sale_requests SET state = 'refused'");
  expect(await counts("problem")).toBe(1);
  const found = async (query: string) => (await shop.list(query)).requests.length;
  expect(await Promise.all(["q=OLGA", "q=99999-0031", "q=olga@x", "q=pedro", "show=site", "show=unpaid", `after=${randomUUID()}`].map(found))).toEqual([1, 1, 1, 0, 0, 1, 0]);
});

test("the ways to send are told to the team for what is sold out too", async () => {
  await sql("UPDATE product_sizes SET stock = 0");
  const quote = (body: object) => shop.teamSale("quotes", body);
  const items = [{ sizeId: shop.sizeId, quantity: 1 }];
  expect(await (await quote({ cep: "01310-100", items })).json()).toMatchObject({ itemsCents: 6500, options: [{ id: "1", days: 8 }, { id: "2" }] });
  expect(await refusal(await quote({ cep: "1", items }))).toEqual([400, "invalid", { cep: "invalid" }]);
});

describe("what a reviewer found", () => {
  const as = (contact: object) => {
    crm.answer = (message) => does(message, { contact: { id: "ct_9", name: "Olga Nery", whatsapp: "5548999990031", email: "olga@exemplo.com", conversationUrl: null, ...contact } });
  };

  test("a sale that may be of somebody else is not changed before the team says who it is", async () => {
    as({ name: "Pedro Nery" });
    const { sale } = await create(whole());
    expect((await detail(sale)).card).toMatchObject({ typed: { name: "Olga Nery" }, can: { edit: false, lose: true } });
    expect(await refusal(await shop.panel.request(`/sales/form?sale=${sale}`))).toEqual([409, "not_now"]);
    expect(await refusal(await shop.teamSale(`${sale}/change`, whole({ version: 1 })))).toEqual([409, "not_now"]);
    expect((await buyerOf())?.held).toMatchObject({ name: "Olga Nery" });
  });

  test("one that is being given up does not become a paid order by itself, and its link ends once the CRM did it", async () => {
    const quotes = shop.store.quoteShipping;
    shop.store.quoteShipping = async () => {
      throw new ServiceError("Melhor Envio", 0);
    };
    const { sale } = await create(whole({ received: true }));
    expect((await complete(sale)).status).toBe(503);
    shop.store.quoteShipping = quotes;
    crm.answer = 503;
    await answered(shop.teamSale(`${sale}/loss`, { id: randomUUID() }));
    expect((await complete(sale)).status).toBe(503);
    crm.answer = { body: { applied: true } };
    await wait("2 minutes");
    await round();
    expect((await detail(sale)).card.request?.state).toBe("told");
    await sql("UPDATE won_sales SET complete_at = now()");
    await completeSales(shop.store);
    expect(await shop.count("orders")).toBe(0);
  });

  test("erasing who was typed takes their data from a sale that is with somebody else", async () => {
    as({ name: "Pedro Nery", email: "pedro@x.com" });
    await create(whole());
    await shop.database.transaction((queries) => forgetPerson(queries, "olga@exemplo.com", true));
    expect(await buyerOf()).toBeNull();
  });

  test("what was asked keeps no private data after the order is paid", async () => {
    const { sale } = await create(form());
    const { card } = await detail(sale);
    crm.answer = 0;
    await answered(shop.teamSale(`${sale}/change`, whole({ email: "", version: card.version, discountCents: 500, totalCents: 15500 })));
    const { items: _, ...order } = shop.form({ expected: { itemsCents: 13000, discountCents: 1000, shippingCents: 3000 } });
    expect((await shop.saleCall(card.link, "/order", order)).status).toBe(201);
    await wait("2 minutes");
    await round();
    expect((await rows()).at(-1)).toMatchObject({ state: "refused", problem: "ordered" });
    shop.gateway.last.payment.state = "paid";
    await sql("UPDATE payments SET checked_at = now() - interval '1 hour'");
    const [access] = await sql<{ number: number; key: string }>("SELECT number, access_key AS key FROM orders");
    await shop.show(access as never);
    expect((await sql("SELECT status FROM orders"))[0]).toEqual({ status: "paid" });
    expect((await rows()).at(-1)).toMatchObject({ state: "done", buyer: null, request: null });
  });

  test("a loss that waited and no longer fits is not asked again by hand", async () => {
    const { sale } = await create(form());
    crm.answer = 0;
    await answered(shop.teamSale(`${sale}/loss`, { id: randomUUID() }));
    const [made] = [...sales.there.values()] as { id: string }[];
    await shop.taken(shop.event("sale.won", { ...made, version: 9, discountCents: 700, requestId: null } as never));
    expect((await detail(sale)).card.request).toMatchObject({ state: "refused", problem: "sale_changed", inDoubt: false });
  });
});
