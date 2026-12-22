import { type RefundChoice, refundOf } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ServiceError } from "./outside.ts";
import { returnMoney } from "./refunds.ts";
import { createTestStore, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore();
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const rowsOf = async (sql: string) => (await shop.database.query(sql)).rows;
const text = async (key: string) => (await rowsOf(`SELECT text FROM outbox_emails WHERE key LIKE '${key}%'`)).map((row) => String(row.text));
const round = async () => {
  await shop.database.query("UPDATE refunds SET next_at = now()");
  await returnMoney(shop.store);
};
const age = (interval: string) =>
  shop.database.query(`UPDATE refunds SET created_at = now() - interval '${interval}', asked_at = asked_at - interval '${interval}'`);
const keys = () => shop.gateway.refunds.map(({ key }) => key);
const silence = () => new ServiceError("Mercado Pago", 0);
const noBalance = () => new ServiceError("Mercado Pago", 400, "insufficient_balance");
const delivery = { stage: "paid", shippingBy: "customer", returnBy: "store", returnPrice: "", refundCents: 6500 };

describe("how much goes back", () => {
  const paid = { totalCents: 8390, shippingCents: 1890, paidCents: 8590, wasSent: true };
  const store: RefundChoice = { shippingBy: "store", returnBy: "store", returnCents: 2000 };
  test.each([
    ["all, with the interest", paid, store, 8590, 0, 0],
    ["without the delivery", paid, { ...store, shippingBy: "customer" }, 6500, 1890, 0],
    ["without the way back", paid, { ...store, returnBy: "customer" }, 6390, 0, 2000],
    ["without both", paid, { shippingBy: "customer", returnBy: "customer", returnCents: 2000 }, 4500, 1890, 2000],
    ["all, when the way back was paid outside", paid, { ...store, returnBy: "customer", returnCents: 0 }, 8590, 0, 0],
    ["all, when nothing was sent", { ...paid, wasSent: false }, { ...store, returnBy: "customer" }, 8590, 0, 0],
    ["all of a pickup", { ...paid, shippingCents: 0 }, { ...store, shippingBy: "customer" }, 8590, 0, 0],
    ["nothing", paid, { ...store, returnBy: "customer", returnCents: 8390 }, 0, 0, 8390],
  ] as const)("%s", (_, order, choice, cents, shippingCents, returnCents) => {
    const isWhole = cents === 8590;
    const kept = { shippingCents, returnCents, interestCents: isWhole ? 0 : 200 };
    expect(refundOf(order, choice)).toEqual({ cents, isWhole, kept });
  });
});

describe("the team chooses who pays", () => {
  test("the delivery, and everyone reads the same amount", async () => {
    const access = await shop.paidOrder();
    const after = await shop.teamOrder(access.number, "cancel", delivery);
    const refund = { state: "done", cents: 6500, kept: { shippingCents: 1890, returnCents: 0, interestCents: 0 } };
    expect(after).toMatchObject({ paidCents: 8390, refundByHand: false, order: { status: "canceled", refund } });
    expect((await shop.show(access)).refund).toEqual(refund);
    expect(shop.gateway.refunds).toEqual([{ cents: 6500, key: expect.any(String) }]);
    expect(after.history[0]?.changes).toEqual([
      { field: "canceled", from: "paid", to: true },
      { field: "shippingByCustomer", from: null, to: 1890 },
    ]);
    const [canceled] = await text("order-canceled");
    expect(canceled).toContain("vamos devolver R$ 65,");
    expect(canceled).toContain("Frete da entrega: R$ 18,90");
    expect(canceled).not.toContain("todo o valor");
    const [returned, ...others] = await text("payment-returned");
    expect(returned).toContain("Devolvemos R$ 65 ");
    expect(others).toEqual([]);
  });

  test("the way back too, only once it left", async () => {
    const { number } = await shop.paidOrder();
    const both = { ...delivery, returnBy: "customer", returnPrice: "20,00", refundCents: 4500 };
    expect(await refusal(await shop.team(number, "cancel", both))).toEqual([409, "changed_elsewhere"]);
    await shop.teamOrder(number, "sent", { carrier: "", tracking: "" });
    const after = await shop.teamOrder(number, "cancel", { ...both, stage: "sent" });
    expect(after.order.refund).toMatchObject({ cents: 4500, kept: { shippingCents: 1890, returnCents: 2000 } });
    expect(after.history[0]?.changes[2]).toEqual({ field: "returnByCustomer", from: null, to: 2000 });
  });

  test("and a way back paid outside takes nothing, but stays in the history", async () => {
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "sent", { carrier: "", tracking: "" });
    const form = { stage: "sent", shippingBy: "store", returnBy: "customer", returnPrice: "", refundCents: 8390 };
    const after = await shop.teamOrder(number, "cancel", form);
    expect(after.order.refund?.cents).toBe(8390);
    expect(shop.gateway.refunds[0]?.cents).toBeNull();
    expect(after.history[0]?.changes[1]).toEqual({ field: "returnByCustomer", from: null, to: 0 });
  });

  test("the interest of a card goes back only with everything", async () => {
    const access = await shop.order({ payment: "card" });
    await shop.pay(access);
    expect((await shop.teamOrder(access.number)).paidCents).toBe(8590);
    expect(await refusal(await shop.team(access.number, "cancel", { ...delivery, refundCents: 6700 }))).toEqual([409, "changed_elsewhere"]);
    const { refund } = (await shop.teamOrder(access.number, "cancel", delivery)).order;
    expect(refund).toMatchObject({ cents: 6500, kept: { shippingCents: 1890, interestCents: 200 } });
    for (const key of ["order-canceled", "payment-returned"]) {
      expect((await text(key))[0]).toContain("Juros do parcelamento: R$ 2");
    }
  });

  test("and what it cannot return leaves the order as it was", async () => {
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "sent", { carrier: "", tracking: "" });
    const form = { stage: "sent", shippingBy: "store", returnBy: "customer" };
    for (const [returnPrice, refundCents] of [["83,90", 0], ["100", -1610], ["20.00", 6390]] as const) {
      expect(await refusal(await shop.team(number, "cancel", { ...form, returnPrice, refundCents }))).toEqual([
        400,
        "invalid",
        { returnPrice: "invalid" },
      ]);
    }
    for (const refundCents of [8390, undefined]) {
      const other = { ...form, returnPrice: "20", refundCents };
      expect(await refusal(await shop.team(number, "cancel", other))).toEqual([409, "changed_elsewhere"]);
    }
    expect((await shop.teamOrder(number)).order.status).toBe("paid");
    expect(await shop.count("refunds")).toBe(0);
  });
});

describe("a part asked for at the gateway", () => {
  test("without an answer is asked again with the same key, and never twice", async () => {
    const { number } = await shop.paidOrder();
    shop.gateway.refuses = silence();
    expect((await shop.teamOrder(number, "cancel", delivery)).order.refund?.state).toBe("waiting");
    // A refusal now says nothing of the request before it.
    shop.gateway.refuses = noBalance();
    await round();
    shop.gateway.refuses = null;
    shop.gateway.loses = true;
    await round();
    await round();
    expect(new Set(keys()).size).toBe(1);
    expect(keys()).toHaveLength(3);
    expect((await shop.teamOrder(number)).order.refund?.state).toBe("done");
    expect(await text("payment-returned")).toHaveLength(1);
  });

  test("in doubt for a day is not asked again, and the team is told once", async () => {
    const { number } = await shop.paidOrder();
    shop.gateway.keeps = true;
    await shop.teamOrder(number, "cancel", delivery);
    await age("25 hours");
    for (let i = 0; i < 3; i++) await round();
    expect(keys()).toHaveLength(1);
    const [email, ...others] = await text("refund-by-hand-team");
    expect(email).toContain("R$ 65 ");
    expect([...others, ...(await text("refund-late-team"))]).toEqual([]);
    expect((await shop.teamOrder(number)).refundByHand).toBe(true);
    expect(await refusal(await shop.team(number, "refunded", {}))).toEqual([409, "not_returned"]);
    // It shows up after all.
    shop.gateway.last.payment.state = "partial";
    await round();
    expect(await shop.teamOrder(number)).toMatchObject({ refundByHand: false, order: { refund: { state: "done", cents: 6500 } } });
  });

  test("clearly refused is asked again with another key, for as long as it takes", async () => {
    const { number } = await shop.paidOrder();
    shop.gateway.refuses = noBalance();
    await shop.teamOrder(number, "cancel", delivery);
    await age("25 hours");
    await round();
    expect(new Set(keys()).size).toBe(2);
    expect((await text("refund-late-team"))[0]).toContain("devolver R$ 65 ");
    shop.gateway.refuses = null;
    await round();
    expect((await shop.teamOrder(number)).order.refund?.state).toBe("done");
  });

  test("of a payment partly returned by someone else waits for a person to say so", async () => {
    const { number } = await shop.paidOrder();
    shop.gateway.last.payment.state = "partial";
    const after = await shop.teamOrder(number, "cancel", delivery);
    expect(after).toMatchObject({ refundByHand: true, order: { refund: { state: "waiting" } } });
    expect(keys()).toEqual([]);
    expect((await shop.teamList()).orders[0]).toMatchObject({ number, refundByHand: true });
    expect(await text("refund-by-hand-team")).toHaveLength(1);
    expect(await text("payment-returned")).toEqual([]);
    const answers = await Promise.all([shop.team(number, "refunded", {}), shop.team(number, "refunded", {})]);
    expect(answers.map(({ status }) => status)).toContain(200);
    const ended = await shop.teamOrder(number);
    expect(ended).toMatchObject({ refundByHand: false, order: { refund: { state: "done", cents: 6500 } } });
    expect(ended.history.filter(({ changes }) => changes[0]?.field === "refunded")).toHaveLength(1);
    expect(await text("payment-returned")).toHaveLength(1);
    expect(await refusal(await shop.team(number, "refunded", {}))).toEqual([409, "not_now"]);
  });

  test("of all of it asks for the rest of a payment partly returned", async () => {
    const { number } = await shop.paidOrder();
    shop.gateway.last.payment.state = "partial";
    const after = await shop.teamOrder(number, "cancel", { stage: "paid" });
    expect(after.order.refund).toMatchObject({ state: "done", cents: 8390 });
    expect(shop.gateway.refunds).toEqual([{ cents: null, key: expect.any(String) }]);
  });

  test("becomes whole when the rest is returned there later", async () => {
    const access = await shop.paidOrder();
    await shop.teamOrder(access.number, "cancel", delivery);
    shop.gateway.last.payment.state = "refunded";
    await shop.notice(shop.gateway.last.id);
    expect((await shop.show(access)).refund).toEqual({ state: "done", cents: 8390, kept: { shippingCents: 0, returnCents: 0, interestCents: 0 } });
    // Each email tells what went back then.
    const told = (await text("payment-returned")).map((email) => /Devolvemos (R\$ [\d,]+\d)/.exec(email)?.[1]);
    expect(told.sort()).toEqual(["R$ 18,90", "R$ 65"]);
  });

  test("is not explained in the email about a repeated payment", async () => {
    const access = await shop.paidOrder();
    const [first] = await rowsOf("SELECT id, order_id FROM payments");
    shop.gateway.payments.set("ORD-TWICE", {
      ...shop.gateway.last.payment,
      id: "ORD-TWICE",
    });
    const { rows } = await shop.database.query<{ id: string }>(
      "INSERT INTO payments (order_id, provider, status, gateway_id, checked_at) VALUES ($1, 'mercado-pago', 'open', 'ORD-TWICE', now()) RETURNING id",
      [first?.order_id],
    );
    shop.gateway.refuses = noBalance();
    await shop.notice("ORD-TWICE");
    await round();
    await shop.teamOrder(access.number, "cancel", delivery);
    shop.gateway.refuses = null;
    await round();
    const [repeated] = await text(`payment-returned:${rows[0]?.id}`);
    expect(repeated).toContain("Devolvemos R$ 83,90 ");
    expect(repeated).not.toContain("Descontamos");
    expect((await text(`payment-returned:${first?.id}`))[0]).toContain("Descontamos");
  });
});
