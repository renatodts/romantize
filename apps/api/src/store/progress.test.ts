import { beforeEach, describe, expect, test, vi } from "vitest";
import { createTestStore, customer, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore({ stock: 50 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const rowsOf = async (sql: string) => (await shop.database.query(sql)).rows;
const emails = async (start: string) =>
  (await rowsOf(`SELECT recipient, subject, text FROM outbox_emails WHERE key LIKE '${start}%' ORDER BY created_at`)) as {
    recipient: string;
    subject: string;
    text: string;
  }[];
const code = "AA123456789BR";

test("the page of an order has what the team needs, and its history", async () => {
  const { number } = await shop.paidOrder();
  await shop.teamOrder(number, "invoice", { issued: true });
  const found = await shop.teamOrder(number);
  expect(found).toMatchObject({
    cpf: "529.982.247-25",
    whatsapp: "+55 48 93618-2576",
    invoiceIssued: true,
    wasSent: false,
    shipment: null,
    order: { email: "ana@example.com", address: expect.arrayContaining(["Avenida Paulista, 1000"]) },
    history: [{ by: "Bia", area: "order", subject: String(number), changes: [{ field: "invoiceIssued", from: false, to: true }] }],
  });
  for (const wrong of [9999, "abc", "99999999999"]) expect(await refusal(await shop.team(wrong))).toEqual([404, "not_found"]);
});

describe("the invoice", () => {
  test("is not taken back from a message once somebody went on with the order", async () => {
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "preparing", {});
    await shop.teamOrder(number, "invoice", { issued: true });
    await shop.teamOrder(number, "sent", { carrier: "PAC", tracking: "" });
    expect(await refusal(await shop.team(number, "invoice", { issued: false, stage: "preparing" }))).toEqual([409, "not_now"]);
    expect((await shop.teamOrder(number, "invoice", { issued: false, stage: "sent" })).invoiceIssued).toBe(false);
  });

  test("is marked on any order that was paid, and taken back", async () => {
    const waiting = await shop.order();
    expect(await refusal(await shop.team(waiting.number, "invoice", { issued: true }))).toEqual([409, "not_now"]);
    const paid = await shop.paidOrder();
    expect(await refusal(await shop.team(paid.number, "invoice", {}))).toEqual([400, "invalid", { issued: "invalid" }]);
    await shop.teamOrder(paid.number, "cancel", { stage: "paid" });
    expect((await shop.teamOrder(paid.number, "invoice", { issued: true })).invoiceIssued).toBe(true);
    expect((await shop.teamList("show=canceled"))[0]?.invoiceIssued).toBe(true);
    const back = await shop.teamOrder(paid.number, "invoice", { issued: false });
    expect(back.invoiceIssued).toBe(false);
    expect(back.history).toHaveLength(3);
  });
});

describe("preparing", () => {
  test("shows to the customer, and is recorded once", async () => {
    const access = await shop.paidOrder();
    await Promise.all([1, 2].map(() => shop.team(access.number, "preparing", {})));
    expect((await shop.show(access)).stage).toBe("preparing");
    expect((await shop.teamOrder(access.number)).history).toHaveLength(1);
  });

  test("is only for an order that is paid and still here", async () => {
    const { number } = await shop.order();
    expect(await refusal(await shop.team(number, "preparing", {}))).toEqual([409, "not_now"]);
    const sent = await shop.paidOrder();
    await shop.teamOrder(sent.number, "sent", { carrier: "PAC", tracking: "" });
    expect(await refusal(await shop.team(sent.number, "preparing", {}))).toEqual([409, "not_now"]);
  });
});

describe("taking the preparation back", () => {
  const back = { started: false };

  test("leaves the order as if nobody had begun, tells no customer, and can be done again", async () => {
    const access = await shop.paidOrder();
    await shop.teamOrder(access.number, "preparing", {});
    const before = await shop.count("outbox_emails");
    const after = await shop.teamOrder(access.number, "preparing", back);
    expect(after.card).toMatchObject({ column: "paid", stage: "paid", prepared: false });
    expect(after.history[0]?.changes).toEqual([{ field: "stage", from: "preparing", to: "paid" }]);
    expect((await shop.show(access)).stage).toBe("paid");
    expect(await shop.count("outbox_emails")).toBe(before);
    // Again is nothing, and is not refused.
    expect((await shop.teamOrder(access.number, "preparing", back)).history).toHaveLength(2);
    expect((await shop.teamOrder(access.number, "preparing", { started: true })).card.column).toBe("preparing");
  });

  test("is refused while a label could still be posted", async () => {
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "preparing", {});
    await shop.teamOrder(number, "label", { priceCents: 1700, invoiceKey: "" });
    expect(await refusal(await shop.team(number, "preparing", back))).toEqual([409, "has_label"]);
    await shop.database.query("UPDATE shipments SET cancel_asked_at = now()");
    expect(await refusal(await shop.team(number, "preparing", back))).toEqual([409, "has_label"]);
    expect((await shop.teamOrder(number)).card.column).toBe("preparing");
    await shop.database.query("UPDATE shipments SET status = 'canceled'");
    expect((await shop.teamOrder(number, "preparing", back)).card.column).toBe("paid");
  });

  test("is refused in any other stage, and while the customer waits for an answer", async () => {
    const waiting = await shop.order();
    expect(await refusal(await shop.team(waiting.number, "preparing", back))).toEqual([409, "not_now"]);
    const sent = await shop.paidOrder();
    await shop.teamOrder(sent.number, "sent", { carrier: "PAC", tracking: "" });
    expect(await refusal(await shop.team(sent.number, "preparing", back))).toEqual([409, "not_now"]);
    const asked = await shop.paidOrder();
    await shop.teamOrder(asked.number, "preparing", {});
    await shop.withdraw(asked);
    expect(await refusal(await shop.team(asked.number, "preparing", back))).toEqual([409, "asked_to_cancel"]);
  });
});

describe("sending by hand", () => {
  test("shows carrier and code to the customer, on the page and by email", async () => {
    const access = await shop.paidOrder();
    const after = await shop.teamOrder(access.number, "sent", { carrier: "Jadlog", tracking: ` ${code.toLowerCase()} ` });
    expect(after).toMatchObject({ wasSent: true, shipment: { provider: "manual", status: "posted" } });
    expect(await shop.show(access)).toMatchObject({ stage: "sent", tracking: { carrier: "Jadlog", code, url: null } });
    const [email, ...others] = await emails("order-sent");
    expect(others).toEqual([]);
    expect(email).toMatchObject({ recipient: "ana@example.com", subject: expect.stringContaining("foi enviado") });
    expect(email?.text).toContain(`Código de rastreio: ${code}`);
    expect(email?.text).toContain("Vai por Jadlog.");
  });

  test("goes without a code, by the shipping that was bought, and tells the code when it comes", async () => {
    const access = await shop.paidOrder();
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: "" });
    expect((await shop.show(access)).tracking).toEqual({ carrier: "Correios PAC", code: "", url: null });
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: code });
    await shop.teamOrder(access.number, "sent", { carrier: "Correios PAC", tracking: code });
    const sent = await emails("order-sent");
    expect(sent).toHaveLength(2);
    expect(sent[0]?.text).toContain("Ainda não temos um código de rastreio.");
    expect(sent[1]?.text).toContain(code);
  });

  test("tells each correction, a code that comes back and one that was wrong included", async () => {
    const access = await shop.paidOrder();
    for (const tracking of ["AAA", "BBB", "AAA", ""]) {
      await shop.teamOrder(access.number, "sent", { carrier: "PAC", tracking });
      expect((await shop.show(access)).tracking?.code).toBe(tracking);
    }
    const sent = await emails("order-sent");
    expect(sent.map(({ text }) => /rastreio: (\w+)/.exec(text)?.[1])).toEqual(["AAA", "BBB", "AAA", undefined]);
  });

  test("refuses a code that no carrier writes", async () => {
    const { number } = await shop.paidOrder();
    for (const tracking of ["AB/12", "A".repeat(41), "código"]) {
      expect(await refusal(await shop.team(number, "sent", { carrier: "PAC", tracking }))).toEqual([
        400,
        "invalid",
        { tracking: "invalid" },
      ]);
    }
    expect((await shop.teamOrder(number, "sent", { carrier: "PAC", tracking: "AB.12-3" })).shipment?.tracking).toBe("AB.12-3");
  });

  test("is refused for an order that cannot leave", async () => {
    const unpaid = await shop.order();
    const pickup = await shop.paidOrder({ delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } });
    const canceled = await shop.paidOrder();
    await shop.teamOrder(canceled.number, "cancel", { stage: "paid" });
    const delivered = await shop.paidOrder();
    await shop.teamOrder(delivered.number, "sent", { carrier: "", tracking: "" });
    await shop.teamOrder(delivered.number, "delivered", { delivered: true });
    const undelivered = await shop.paidOrder();
    await shop.database.query("UPDATE orders SET sent_at = now(), undelivered_at = now() WHERE number = $1", [undelivered.number]);
    for (const { number } of [unpaid, pickup, canceled, delivered, undelivered]) {
      expect(await refusal(await shop.team(number, "sent", { carrier: "PAC", tracking: "X1" }))).toEqual([409, "not_now"]);
    }
    expect(await rowsOf("SELECT 1 FROM shipments")).toHaveLength(1);
  });

  test("takes the place of a label that was not used", async () => {
    const { number } = await shop.paidOrder();
    await shop.database.query(
      "INSERT INTO shipments (order_id, provider, status, carrier_id, service, tracking) SELECT id, 'melhor-envio', 'ready', 'me-1', 'Correios PAC', 'LABEL1' FROM orders",
    );
    await shop.teamOrder(number, "sent", { carrier: "Moto", tracking: code });
    expect(await rowsOf("SELECT status, service, tracking, by_hand FROM shipments")).toEqual([
      { status: "posted", service: "Moto", tracking: code, by_hand: true },
    ]);
  });
});

describe("delivering", () => {
  test("a sent order is told once, with the last day to give up", async () => {
    const access = await shop.paidOrder();
    expect(await refusal(await shop.team(access.number, "delivered", { delivered: true }))).toEqual([409, "not_now"]);
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: code });
    await Promise.all([1, 2].map(() => shop.team(access.number, "delivered", { delivered: true })));
    const order = await shop.show(access);
    expect(order).toMatchObject({ stage: "delivered", withdrawUntil: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    const [email, ...others] = await emails("order-delivered");
    expect(others).toEqual([]);
    expect(email?.text).toContain(order.withdrawUntil?.split("-").reverse().join("/"));
    expect((await shop.teamOrder(access.number)).history).toHaveLength(2);
  });

  test("a pickup is handed over without being sent", async () => {
    const access = await shop.paidOrder({ delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } });
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    expect((await shop.show(access)).stage).toBe("delivered");
    expect((await emails("order-delivered"))[0]?.subject).toContain("retirado");
  });

  test("by mistake is taken back, and with it the end of the period", async () => {
    const access = await shop.paidOrder();
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: code });
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    await shop.teamOrder(access.number, "delivered", { delivered: false });
    expect(await shop.show(access)).toMatchObject({ stage: "sent", withdrawUntil: null, canWithdraw: true });
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    expect(await emails("order-delivered")).toHaveLength(2);
  });
});

test("a customer's name goes into the emails as text", async () => {
  const { number } = await shop.paidOrder({ ...customer, name: "Ana <b>Souza</b>" });
  await shop.teamOrder(number, "sent", { carrier: "<i>Moto</i>", tracking: "" });
  const [row] = await rowsOf("SELECT html FROM outbox_emails WHERE key LIKE 'order-sent%'");
  expect(row?.html).not.toContain("<i>");
});
