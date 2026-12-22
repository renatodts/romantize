import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { simulatedLabels } from "./carrier-labels.ts";
import { followParcels } from "./parcels.ts";
import { createTestStore, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore({ stock: 50 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  };
});

const rowsOf = async (sql: string) => (await shop.database.query(sql)).rows;
const shipments = () => rowsOf("SELECT status, carrier_id, tracking FROM shipments ORDER BY created_at");
const emails = async () =>
  (await rowsOf("SELECT key FROM outbox_emails WHERE key NOT LIKE 'order-paid%' AND key NOT LIKE 'order-received%' ORDER BY created_at")).map(
    ({ key }) => String(key).split(":")[0],
  );
/** The job's next round, 30 minutes later. */
const follow = async () => {
  await shop.database.query("UPDATE shipments SET checked_at = now() - interval '31 minutes' WHERE checked_at IS NOT NULL");
  await followParcels(shop.store);
};
const buy = (number: number, body: object = { priceCents: 1700 }) => shop.team(number, "label", body);
async function labeled() {
  const access = await shop.paidOrder();
  expect((await buy(access.number)).status).toBe(200);
  return access;
}
const says = (state: "ready" | "posted" | "delivered" | "undelivered" | "canceled", tracking = "", id = "me-1") =>
  shop.labels.labels.set(id, { state, tracking, problem: "" });

describe("buying", () => {
  test("shows the service, its price today and what was paid, and buys only when asked", async () => {
    const { number } = await shop.paidOrder();
    expect(await (await shop.team(`${number}/label`)).json()).toEqual({
      service: "Correios PAC",
      priceCents: 1700,
      paidCents: 1890,
    });
    expect(shop.labels.requests).toEqual([]);
    const after = await shop.teamOrder(number, "label", { priceCents: 1700 });
    expect(after.shipment).toMatchObject({ provider: "melhor-envio", status: "ready", service: "Correios PAC", priceCents: 1700 });
    expect(after.history[0]?.changes).toEqual([{ field: "label", from: null, to: 1700 }]);
    expect(shop.labels.requests[0]).toMatchObject({
      reference: String(number),
      serviceId: "1",
      from: { legalName: "Romantize Ltda", cep: "88010-000" },
      to: { name: "Ana Souza", cpf: "52998224725", cep: "01310100", street: "Avenida Paulista", number: "1000" },
      items: [{ name: "Calma, 170 g", quantity: 1, priceCents: 6500 }],
      invoiceKey: "",
    });
    expect(await emails()).toEqual([]);
  });

  test("is not for a pickup, an unpaid order or one that left", async () => {
    const pickup = await shop.paidOrder({ delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } });
    const unpaid = await shop.order();
    const sent = await shop.paidOrder();
    await shop.teamOrder(sent.number, "sent", { carrier: "", tracking: "" });
    for (const { number } of [pickup, unpaid, sent]) {
      expect(await refusal(await shop.team(`${number}/label`))).toEqual([409, "not_now"]);
      expect(await refusal(await buy(number))).toEqual([409, "not_now"]);
    }
  });

  test("leads to sending by hand when the service cannot take it, or the origin is another address", async () => {
    const { number } = await shop.paidOrder();
    shop.labels.offer = null;
    expect(await refusal(await shop.team(`${number}/label`))).toEqual([409, "no_label"]);
    expect(await refusal(await buy(number))).toEqual([409, "no_label"]);
    await shop.database.query("UPDATE store_settings SET origin_cep = '88015000'");
    expect(await refusal(await buy(number))).toEqual([409, "other_origin"]);
    expect(await shipments()).toEqual([]);
  });

  test("a simulated label is never bought for an order that is not a test", async () => {
    shop = await createTestStore({ stock: 5, test: false });
    shop.store.labels = shop.store.simulatedLabels;
    const { number } = await shop.paidOrder();
    expect(await refusal(await shop.team(`${number}/label`))).toEqual([409, "no_label"]);
    expect(await refusal(await buy(number))).toEqual([409, "no_label"]);
  });

  test("asks for the invoice's key while the invoice is marked as issued", async () => {
    const { number } = await shop.paidOrder();
    await shop.database.query("UPDATE store_settings SET state_register = '123456789'");
    await shop.teamOrder(number, "invoice", { issued: true });
    const key = "42261211222333000181550010000000011000000010";
    const digit = (() => {
      let sum = 0;
      for (let i = 0; i < 43; i++) sum += Number(key[42 - i]) * ((i % 8) + 2);
      return sum % 11 < 2 ? 0 : 11 - (sum % 11);
    })();
    const right = key.slice(0, 43) + digit;
    expect(await refusal(await buy(number))).toEqual([400, "invalid", { invoiceKey: "required" }]);
    for (const wrong of [right.slice(1), `${right.slice(0, 43)}x`, `${right.slice(0, 43)}${(digit + 1) % 10}`]) {
      expect(await refusal(await buy(number, { priceCents: 1700, invoiceKey: wrong }))).toEqual([
        400,
        "invalid",
        { invoiceKey: "invalid" },
      ]);
    }
    const spaced = right.replace(/(.{4})/g, "$1 ").trim();
    await shop.teamOrder(number, "label", { priceCents: 1700, invoiceKey: spaced });
    expect(shop.labels.requests[0]).toMatchObject({ invoiceKey: right, from: { stateRegister: "123456789" } });
    await shop.database.query("UPDATE store_settings SET state_register = ''");
  });

  test("pays nothing when it costs more than was shown, in the quote or in the cart", async () => {
    const { number } = await shop.paidOrder();
    expect(await refusal(await buy(number, { priceCents: 1699 }))).toEqual([409, "price_changed"]);
    expect(await shipments()).toEqual([]);
    shop.labels.cartCents = 1701;
    expect(await refusal(await buy(number))).toEqual([409, "price_changed"]);
    expect(shop.labels).toMatchObject({ paid: [], removed: ["me-1"] });
    shop.labels.cartCents = null;
    expect((await buy(number)).status).toBe(200);
    expect(shop.labels.paid).toHaveLength(1);
  });

  test("twice, or by two people at once, pays one label", async () => {
    const { number } = await shop.paidOrder();
    await Promise.all([buy(number), buy(number), buy(number)]);
    expect((await buy(number)).status).toBe(200);
    expect(shop.labels.paid).toHaveLength(1);
    expect(await shipments()).toEqual([{ status: "ready", carrier_id: shop.labels.paid[0], tracking: "" }]);
    expect((await shop.teamOrder(number)).history).toHaveLength(1);
  });

  test.each(["add", "pay", "generate"] as const)("goes on after the answer to %s was lost, and pays once", async (step) => {
    const { number } = await shop.paidOrder();
    shop.labels.loses = [step];
    const first = await buy(number);
    if (step === "pay") expect(first.status).toBe(200);
    else expect(await refusal(first)).toEqual([503, "unavailable"]);
    shop.labels.loses = [];
    expect((await buy(number)).status).toBe(200);
    expect(shop.labels.paid).toHaveLength(1);
    expect((await shop.teamOrder(number)).shipment?.status).toBe("ready");
  });

  test("the job finishes a label that was paid, and never pays one", async () => {
    const { number } = await shop.paidOrder();
    shop.labels.loses = ["generate"];
    await buy(number);
    shop.labels.loses = [];
    await follow();
    expect((await shop.teamOrder(number)).shipment?.status).toBe("ready");

    shop.labels.refuses.pay = "Saldo insuficiente.";
    const other = await shop.paidOrder();
    expect(await refusal(await buy(other.number))).toEqual([409, "label_refused"]);
    shop.labels.refuses = {};
    await follow();
    expect((await shop.teamOrder(other.number)).shipment).toMatchObject({ status: "buying", problem: "Saldo insuficiente." });
    expect(shop.labels.paid).toHaveLength(1);
    expect((await shop.teamOrder(other.number, "label", { priceCents: 1700 })).shipment).toMatchObject({
      status: "ready",
      problem: "",
    });
  });

  test("shows what was refused, and lets another be tried", async () => {
    const { number } = await shop.paidOrder();
    shop.labels.refuses.add = "O telefone é inválido.";
    expect(await refusal(await buy(number))).toEqual([409, "label_refused"]);
    expect((await shop.teamOrder(number)).shipment).toMatchObject({ status: "buying", problem: "O telefone é inválido." });
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("telefone"));
    shop.labels.refuses = {};
    expect((await buy(number)).status).toBe(200);
  });

  test("another can be bought after the item left the cart, or the label expired", async () => {
    const { number } = await shop.paidOrder();
    shop.labels.refuses.pay = "Saldo insuficiente.";
    await buy(number);
    shop.labels.refuses = {};
    shop.labels.labels.clear();
    await follow();
    expect(await shipments()).toMatchObject([{ status: "buying" }]);
    await shop.database.query("UPDATE shipments SET created_at = now() - interval '8 days'");
    await follow();
    expect(await shipments()).toMatchObject([{ status: "canceled" }]);
    await buy(number);
    says("canceled", "", "me-2");
    await follow();
    expect((await shop.teamOrder(number)).shipment).toBeNull();
    expect((await buy(number)).status).toBe(200);
  });
});

describe("going on with a purchase that stopped", () => {
  const stopped = async () => {
    const access = await shop.paidOrder();
    shop.labels.refuses.pay = "Saldo insuficiente.";
    expect((await buy(access.number)).status).toBe(409);
    shop.labels.refuses = {};
    return access;
  };

  test("never pays more than what is agreed to now", async () => {
    const { number } = await stopped();
    shop.labels.offer = { priceCents: 1200, volume: { height: 12, width: 20, length: 20, weight: 0.4 } };
    expect((await buy(number, { priceCents: 1200 })).status).toBe(200);
    expect(shop.labels).toMatchObject({ removed: ["me-1"], paid: ["me-2"] });
    expect((await shop.teamOrder(number)).shipment?.priceCents).toBe(1200);
  });

  test("sends the invoice's key that came meanwhile", async () => {
    const { number } = await stopped();
    await shop.teamOrder(number, "invoice", { issued: true });
    const invoiceKey = "42261211222333000181550010000000011000000012";
    expect((await buy(number, { priceCents: 1700, invoiceKey })).status).toBe(200);
    expect(shop.labels.requests.map((request) => request.invoiceKey)).toEqual(["", invoiceKey]);
    expect(shop.labels.paid).toEqual(["me-2"]);
  });

  test("makes another when the unpaid one left the cart", async () => {
    const { number } = await stopped();
    shop.labels.labels.clear();
    expect((await buy(number)).status).toBe(200);
    expect(shop.labels.paid).toEqual(["me-2"]);
  });
});

test("a paid label missing from an answer goes on, and is never paid for twice", async () => {
  const { number } = await labeled();
  await shop.database.query("UPDATE shipments SET created_at = now() - interval '9 days'");
  const label = shop.labels.labels.get("me-1");
  shop.labels.labels.clear();
  await follow();
  if (label) shop.labels.labels.set("me-1", label);
  expect((await buy(number)).status).toBe(200);
  expect(shop.labels.paid).toEqual(["me-1"]);
  expect(await shipments()).toMatchObject([{ status: "ready" }]);
});

test("the panel shows what the label cost", async () => {
  const { number } = await shop.paidOrder();
  shop.labels.cartCents = 1500;
  expect((await shop.teamOrder(number, "label", { priceCents: 1700 })).shipment?.priceCents).toBe(1500);
});

describe("the parcel", () => {
  test("posted and delivered reach the customer once, with the code when it comes", async () => {
    const access = await labeled();
    says("posted");
    await follow();
    await follow();
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { carrier: "Correios PAC", code: "" } });
    expect(await emails()).toEqual(["order-sent"]);
    says("posted", "BR1");
    await follow();
    expect((await shop.show(access)).tracking?.code).toBe("BR1");
    expect(await emails()).toEqual(["order-sent", "order-sent"]);
    says("delivered", "BR1");
    await follow();
    await follow();
    expect((await shop.show(access)).stage).toBe("delivered");
    expect(await emails()).toEqual(["order-sent", "order-sent", "order-delivered"]);
  });

  test("delivered without being seen on the way sends one email", async () => {
    const access = await labeled();
    says("delivered", "BR1");
    await follow();
    expect((await shop.show(access)).stage).toBe("delivered");
    expect(await emails()).toEqual(["order-delivered"]);
  });

  test("not delivered goes back to the team, and can be sent again once it returns", async () => {
    const access = await labeled();
    says("posted", "BR1");
    await follow();
    says("undelivered", "BR1");
    await follow();
    await follow();
    expect((await shop.show(access)).stage).toBe("undelivered");
    expect((await shop.teamList()).orders.map(({ number }) => number)).toEqual([access.number]);
    expect(await emails()).toEqual(["order-sent", "undelivered-team"]);
    await shop.teamOrder(access.number, "returned", {});
    expect(await shop.show(access)).toMatchObject({ stage: "preparing", tracking: null });
    expect((await buy(access.number)).status).toBe(200);
    says("posted", "BR2", "me-2");
    await follow();
    expect((await shop.show(access)).tracking?.code).toBe("BR2");
  });

  test("is asked about every 30 minutes, and not after someone said how it was sent", async () => {
    const access = await labeled();
    const read = vi.spyOn(shop.labels, "read");
    await followParcels(shop.store);
    expect(read).toHaveBeenCalledTimes(1);
    await followParcels(shop.store);
    expect(read).toHaveBeenCalledTimes(1);
    await shop.teamOrder(access.number, "sent", { carrier: "Moto", tracking: "X1" });
    says("canceled");
    await follow();
    expect(read).toHaveBeenCalledTimes(1);
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { carrier: "Moto", code: "X1" } });
  });

  test("something unknown or a silent service changes nothing", async () => {
    const access = await labeled();
    shop.labels.labels.set("me-1", { state: "unknown", tracking: "", problem: "" });
    await follow();
    shop.labels.silent = true;
    await follow();
    expect((await shop.teamOrder(access.number)).shipment?.status).toBe("ready");
  });

  test("of the simulation is posted after 2 minutes and delivered after 4", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    shop.store.labels = simulatedLabels(shop.database);
    shop.carriers.options = [{ id: "simulated-pac", name: "Correios PAC", priceCents: 1890, days: 5 }];
    const access = await shop.paidOrder({ shippingId: "simulated-pac" });
    const { priceCents } = (await (await shop.team(`${access.number}/label`)).json()) as { priceCents: number };
    await shop.teamOrder(access.number, "label", { priceCents });
    expect(await (await shop.team(`${access.number}/label/file`)).json()).toEqual({ url: null });
    await followParcels(shop.store);
    expect((await shop.show(access)).stage).toBe("paid");
    vi.advanceTimersByTime(120_000);
    await followParcels(shop.store);
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { code: `TESTE${access.number}`, url: null } });
    vi.advanceTimersByTime(120_000);
    await followParcels(shop.store);
    expect((await shop.show(access)).stage).toBe("delivered");
  });
});

describe("a notice of Melhor Envio", () => {
  const notice = (body: string, signature: string) =>
    shop.api.request("/api/webhooks/melhor-envio", { method: "POST", headers: { "x-me-signature": signature }, body });
  const sign = (body: string, secret = "segredo-me") => createHmac("sha256", secret).update(body).digest("base64");
  const body = JSON.stringify({ event: "order.posted", data: { id: "me-1", status: "delivered" } });

  test("signed, asks about the label at once, and believes only the answer", async () => {
    const access = await labeled();
    await followParcels(shop.store);
    says("posted", "BR1");
    const read = vi.spyOn(shop.labels, "read");
    expect((await notice(body, sign(body))).status).toBe(200);
    expect(read).toHaveBeenCalledTimes(1);
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { code: "BR1" } });
    for (const other of ["not json", "{}", JSON.stringify({ data: { id: "someone-else" } })]) {
      expect((await notice(other, sign(other))).status).toBe(200);
    }
    expect(read).toHaveBeenCalledTimes(1);
  });

  test("is refused without the right signature, or without a secret", async () => {
    await labeled();
    await followParcels(shop.store);
    const read = vi.spyOn(shop.labels, "read");
    for (const signature of ["", "AAAA", sign(body, "outro"), sign(`${body} `)]) {
      expect(await refusal(await notice(body, signature))).toEqual([401, "not_signed"]);
    }
    shop.store.labelSecret = null;
    expect(await refusal(await notice(body, sign(body)))).toEqual([401, "not_signed"]);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("a label", () => {
  test("opens to print while it is ready", async () => {
    const { number } = await shop.paidOrder();
    expect(await refusal(await shop.team(`${number}/label/file`))).toEqual([409, "not_now"]);
    await buy(number);
    expect(await (await shop.team(`${number}/label/file`)).json()).toEqual({ url: "https://etiquetas.test/me-1.pdf" });
  });

  test("is canceled, and then another is possible", async () => {
    const { number } = await labeled();
    expect((await shop.teamOrder(number, "label/cancel", {})).shipment).toBeNull();
    expect(shop.labels.labels.get("me-1")?.state).toBe("canceled");
    expect((await buy(number)).status).toBe(200);
    expect(shop.labels.paid).toEqual(["me-1", "me-2"]);
  });

  test("goes on being the parcel until the carrier confirms", async () => {
    const { number } = await labeled();
    shop.labels.silent = true;
    expect((await shop.teamOrder(number, "label/cancel", {})).shipment).toMatchObject({ status: "ready", canceling: true });
    expect(await refusal(await buy(number))).toEqual([409, "not_now"]);
    shop.labels.silent = false;
    await followParcels(shop.store);
    expect((await shop.teamOrder(number)).shipment).toBeNull();
    expect((await shop.teamOrder(number)).history.map(({ changes }) => changes[0]?.to)).toEqual([null, 1700]);
  });

  test("that was posted meanwhile is a sent order", async () => {
    const access = await labeled();
    says("posted", "BR1");
    await shop.teamOrder(access.number, "label/cancel", {});
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { code: "BR1" } });
    expect(await emails()).toEqual(["order-sent"]);
    expect(await refusal(await shop.team(access.number, "label/cancel", {}))).toEqual([409, "not_now"]);
  });

  test("not used never gives its code to the customer", async () => {
    const access = await labeled();
    says("ready", "ME111BR");
    await follow();
    await shop.teamOrder(access.number, "sent", { carrier: "Moto", tracking: "" });
    expect((await shop.show(access)).tracking).toEqual({ carrier: "Moto", code: "", url: null });
    says("posted", "ME111BR");
    await follow();
    expect((await shop.show(access)).tracking?.code).toBe("");
  });

  test("that took the parcel is still followed after someone marked it as sent", async () => {
    const access = await labeled();
    await shop.teamOrder(access.number, "sent", { carrier: "Correios PAC", tracking: "" });
    says("delivered", "BR1");
    await follow();
    expect(await shop.show(access)).toMatchObject({ stage: "delivered", tracking: { code: "BR1" } });
  });

  test("never paid leaves the cart", async () => {
    const { number } = await shop.paidOrder();
    shop.labels.refuses.pay = "Saldo insuficiente.";
    await buy(number);
    await shop.teamOrder(number, "label/cancel", {});
    expect(shop.labels.removed).toEqual(["me-1"]);
    expect((await shop.teamOrder(number)).shipment).toBeNull();
  });

  test.each(["X1", ""])("being canceled still is, after the parcel went another way with the code '%s'", async (tracking) => {
    const { number } = await labeled();
    shop.labels.silent = true;
    await shop.teamOrder(number, "label/cancel", {});
    await shop.teamOrder(number, "sent", { carrier: "Moto", tracking });
    shop.labels.silent = false;
    await follow();
    expect(shop.labels.labels.get("me-1")?.state).toBe("canceled");
    expect((await shop.teamOrder(number)).shipment).toMatchObject({ status: "posted", service: "Moto", canceling: false });
  });
});
