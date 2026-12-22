import type { Order, OrderAccess } from "@romantize/core";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { followParcels } from "./parcels.ts";
import { periodLasts } from "./orders.ts";
import { sendEmails } from "./outbox.ts";
import { ServiceError } from "./outside.ts";
import { returnMoney } from "./refunds.ts";
import { createTestStore, refusal } from "./store.testing.ts";
import { tendOrders } from "./tending.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore();
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

const answer = async (response: Response | Promise<Response>) => (await (await response).json()) as Order;
const rowsOf = async (sql: string) => (await shop.database.query(sql)).rows;
const status = async () => (await rowsOf("SELECT status FROM orders ORDER BY number"))[0]?.status;
const stocks = async () =>
  (await rowsOf(`SELECT stock FROM product_sizes WHERE id = '${shop.sizeId}'`))[0]?.stock;
const refunds = () => rowsOf("SELECT status, attempts FROM refunds ORDER BY created_at");
const emails = async () => (await rowsOf("SELECT split_part(key, ':', 1) AS key FROM outbox_emails ORDER BY key")).map(({ key }) => String(key));
const nothing = { shippingCents: 0, returnCents: 0, interestCents: 0 };
const silence = () => new ServiceError("Mercado Pago", 0);
/** Lets the next round of refunds happen now. */
const soon = () => shop.database.query("UPDATE refunds SET next_at = now()");

async function paidOrder(changes?: Record<string, unknown>): Promise<OrderAccess> {
  const access = await shop.order(changes);
  shop.gateway.last.payment.state = "paid";
  expect((await shop.show(access)).status).toBe("paid");
  return access;
}

describe("an order that waits", () => {
  test("ends its Pix first, frees its units, and says that nothing was charged", async () => {
    shop = await createTestStore({ stock: 1 });
    const access = await shop.order();
    expect((await shop.show(access)).canCancel).toBe(true);
    expect(await answer(shop.cancel(access))).toMatchObject({ status: "canceled", canCancel: false, refund: null, pix: null });
    expect(shop.gateway.canceled).toHaveLength(1);
    expect(await refunds()).toEqual([]);
    expect(await emails()).toEqual(["order-canceled", "order-received"]);
    expect((await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'order-canceled%'"))[0]?.text).toContain("Nada foi cobrado.");
    expect((await shop.post("/orders", shop.form())).status).toBe(201);
  });

  test("that was paid at that moment stays paid", async () => {
    const access = await shop.order();
    shop.gateway.cancel = async () => {
      shop.gateway.last.payment.state = "paid";
    };
    expect(await answer(shop.cancel(access))).toMatchObject({ status: "paid", refund: null });
    expect(await refunds()).toEqual([]);
  });

  test("that was paid before the customer asked, unknown to them, stays paid until they agree again", async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "paid";
    await shop.notice(shop.gateway.last.id);
    expect(await answer(shop.cancel(access, false))).toMatchObject({ status: "paid", refund: null, canCancel: true });
    expect(await refunds()).toEqual([]);
    expect((await answer(shop.cancel(access))).status).toBe("canceled");
  });

  test("stays as it is while the gateway is silent", async () => {
    const access = await shop.order();
    shop.gateway.error = silence();
    expect(await refusal(await shop.cancel(access))).toEqual([503, "unavailable"]);
    expect(await status()).toBe("awaiting_payment");
  });

  test("with a card being checked waits for its answer", async () => {
    const access = await shop.order({ payment: "card" });
    shop.gateway.card = { state: "open", problem: "" };
    expect((await answer(shop.pay(access))).canCancel).toBe(false);
    expect(await refusal(await shop.cancel(access))).toEqual([409, "card_checking"]);
    shop.gateway.last.payment.state = "closed";
    expect((await answer(shop.cancel(access))).status).toBe("canceled");
  });

  test("does not come back for the same request", async () => {
    const form = shop.form();
    const access = (await (await shop.post("/orders", form)).json()) as OrderAccess;
    await shop.cancel(access);
    expect(await refusal(await shop.post("/orders", form))).toEqual([409, "request_reused"]);
  });
});

describe("a paid order", () => {
  test("gives everything back, and says so only when the gateway does", async () => {
    const access = await shop.order({ payment: "card" });
    await shop.pay(access);
    shop.gateway.keeps = true;
    expect(await answer(shop.cancel(access))).toMatchObject({
      status: "canceled",
      refund: { state: "waiting", cents: 8590 },
    });
    expect(await emails()).toEqual([
      "order-canceled",
      "order-canceled-team",
      "order-paid",
      "order-paid-team",
      "order-received-card",
    ]);
    await soon();
    await returnMoney(shop.store);
    expect((await shop.show(access)).refund?.state).toBe("waiting");
    shop.gateway.keeps = false;
    await soon();
    await returnMoney(shop.store);
    expect((await shop.show(access)).refund).toEqual({ state: "done", cents: 8590, kept: nothing });
    expect(await emails()).toContain("payment-returned");
  });

  test("canceled twice, and at once, makes one refund", async () => {
    const access = await paidOrder();
    await Promise.all([shop.cancel(access), shop.cancel(access)]);
    expect((await answer(shop.cancel(access))).refund?.state).toBe("done");
    expect(await refunds()).toEqual([{ status: "done", attempts: 1 }]);
    expect(shop.gateway.refunded).toHaveLength(1);
    expect((await emails()).filter((key) => key === "payment-returned")).toHaveLength(1);
  });

  test("whose refund had no answer is read again before it is asked again", async () => {
    const access = await paidOrder();
    shop.gateway.loses = true;
    expect((await answer(shop.cancel(access))).refund?.state).toBe("done");

    shop = await createTestStore();
    const other = await paidOrder();
    shop.gateway.error = silence();
    expect((await answer(shop.cancel(other))).refund?.state).toBe("waiting");
    shop.gateway.error = null;
    // Someone did it at Mercado Pago meanwhile.
    shop.gateway.last.payment.state = "refunded";
    await soon();
    await returnMoney(shop.store);
    expect(await refunds()).toEqual([{ status: "done", attempts: 2 }]);
    expect(shop.gateway.refunded).toEqual([]);
  });

  test("that takes more than a day tells the team once, and goes on trying within the hour", async () => {
    const access = await paidOrder();
    shop.gateway.keeps = true;
    await shop.cancel(access);
    await shop.database.query("UPDATE refunds SET created_at = now() - interval '25 hours', attempts = 30");
    for (let i = 0; i < 2; i++) {
      await soon();
      await returnMoney(shop.store);
    }
    expect((await emails()).filter((key) => key === "refund-late-team")).toHaveLength(1);
    expect(await rowsOf("SELECT next_at <= now() + interval '1 hour' AS soon, next_at > now() AS later FROM refunds")).toEqual([
      { soon: true, later: true },
    ]);
  });

  test("can be canceled alone for 7 days, and an expired one never", async () => {
    const access = await paidOrder();
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '6 days 23 hours'");
    expect((await shop.show(access)).canCancel).toBe(true);
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '7 days 1 minute'");
    expect((await shop.show(access)).canCancel).toBe(false);
    expect(await refusal(await shop.cancel(access))).toEqual([409, "not_cancelable"]);

    const other = await shop.order();
    await shop.expire();
    await tendOrders(shop.store);
    expect(await refusal(await shop.cancel(other))).toEqual([409, "not_cancelable"]);
  });

  test("opens and cancels only with its key", async () => {
    const access = await paidOrder();
    expect(await refusal(await shop.cancel({ ...access, key: "outra" }))).toEqual([404, "not_found"]);
    expect(await status()).toBe("paid");
  });

  test("paid by the version before this one is returned too", async () => {
    const access = await paidOrder();
    await shop.database.query("UPDATE orders SET paid_by = NULL");
    expect((await answer(shop.cancel(access))).refund?.state).toBe("done");
  });
});

describe("the stock", () => {
  const movements = () => rowsOf("SELECT from_quantity, to_quantity, reason FROM stock_movements ORDER BY id");

  test("of a test order stays as the team typed it", async () => {
    await shop.cancel(await paidOrder());
    expect(await stocks()).toBe(2);
    expect(await movements()).toEqual([]);
  });

  test("gets back, once, the units of an order that is not a test", async () => {
    shop = await createTestStore({ test: false });
    const access = await paidOrder();
    expect(await stocks()).toBe(1);
    await shop.cancel(access);
    await shop.cancel(access);
    expect(await stocks()).toBe(2);
    expect(await movements()).toEqual([
      { from_quantity: 2, to_quantity: 1, reason: "sale" },
      { from_quantity: 1, to_quantity: 2, reason: "cancel" },
    ]);
  });

  test("gets back only what the order had taken", async () => {
    shop = await createTestStore({ test: false });
    const access = await shop.order({
      items: [{ sizeId: shop.sizeId, quantity: 2 }],
      expected: { itemsCents: 13000, shippingCents: 1890 },
    });
    // The team counted one less while the order waited.
    await shop.database.query("UPDATE product_sizes SET stock = 1");
    shop.gateway.last.payment.state = "paid";
    await shop.show(access);
    expect(await stocks()).toBe(0);
    await shop.cancel(access);
    expect(await stocks()).toBe(1);
  });
});

describe("money that should not stay", () => {
  test("a payment that arrives when the units ended cancels the order and goes back", async () => {
    shop = await createTestStore({ stock: 1, test: false });
    const access = await shop.order();
    const { id, payment } = shop.gateway.last;
    await shop.expire();
    await tendOrders(shop.store);
    await shop.order();
    payment.state = "paid";
    await shop.notice(id);
    await returnMoney(shop.store);
    expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "done", cents: 8390 } });
    expect(await stocks()).toBe(1);
    const [email] = await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'order-canceled:%'");
    expect(email?.text).toContain("quando as velas já tinham acabado");
  });

  test("a payment that arrives after the order was canceled goes back", async () => {
    const access = await shop.order();
    await shop.cancel(access);
    shop.gateway.last.payment.state = "paid";
    await shop.notice(shop.gateway.last.id);
    await returnMoney(shop.store);
    expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "done" } });
  });

  test("a second payment goes back, and the order stays paid by the first", async () => {
    const access = await shop.order({ payment: "card" });
    shop.gateway.error = silence();
    await shop.pay(access);
    shop.gateway.error = null;
    await shop.database.query("UPDATE payments SET created_at = now() - interval '6 minutes', checked_at = now() - interval '1 hour'");
    await shop.show(access);
    await shop.pay(access);
    // The first charge had been made after all.
    const { reference = "", cents = 0 } = shop.gateway.charges[0] ?? {};
    const late = { id: "ORD-LATE", state: "paid" as const, reference, cents, chargedCents: cents, problem: "" };
    shop.gateway.payments.set("ORD-LATE", late);
    await shop.notice("ORD-LATE");
    await returnMoney(shop.store);
    expect(shop.gateway.refunded).toEqual(["ORD-LATE"]);
    expect(await shop.show(access)).toMatchObject({ status: "paid", refund: null, card: { state: "paid" } });
    const [email] = await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'payment-returned%'");
    expect(email?.text).toContain("Era um pagamento repetido.");
    // Its own notice says the same again, and changes nothing.
    await shop.notice("ORD-LATE", { requestId: "r-2" });
    expect(await status()).toBe("paid");
    // Canceling it then gives back one payment, not the two.
    shop.gateway.keeps = true;
    expect((await answer(shop.cancel(access))).refund).toEqual({ state: "waiting", cents: 8590, kept: nothing });
  });

  test("the same payment read as paid twice is not returned", async () => {
    await paidOrder();
    await shop.notice(shop.gateway.last.id);
    await shop.notice(shop.gateway.last.id, { requestId: "r-2" });
    expect(await refunds()).toEqual([]);
  });

  test("a refund made at Mercado Pago cancels the order, and leaves the stock to the team", async () => {
    shop = await createTestStore({ test: false });
    const access = await paidOrder();
    shop.gateway.last.payment.state = "refunded";
    await shop.notice(shop.gateway.last.id);
    expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "done" } });
    expect(await stocks()).toBe(1);
    expect(await emails()).toEqual(expect.arrayContaining(["order-canceled", "order-canceled-team", "payment-returned"]));
  });

  test("a payment made and returned before the store heard of it ends the order", async () => {
    const access = await shop.order();
    shop.gateway.last.payment.state = "refunded";
    await shop.notice(shop.gateway.last.id);
    expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "done", cents: 8390 } });
    const [email] = await rowsOf("SELECT text FROM outbox_emails WHERE key LIKE 'payment-returned%'");
    expect(email?.text).not.toContain("repetido");
  });

  test("a dispute changes nothing, and is logged", async () => {
    await paidOrder();
    shop.gateway.last.payment.state = "closed";
    await shop.notice(shop.gateway.last.id);
    expect(await status()).toBe("paid");
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("in dispute"));
  });

  test("simulated orders are returned by the simulation after the credential arrives", async () => {
    const { gateway } = shop.store;
    shop.store.gateway = async () => shop.store.simulation;
    const access = await shop.order({ payment: "card" });
    await shop.pay(access, { token: "simulated-approved" });
    shop.store.gateway = gateway;
    expect((await answer(shop.cancel(access))).refund?.state).toBe("done");
    expect(shop.gateway.refunded).toEqual([]);
  });
});

describe("canceling alone", () => {
  const labeled = async () => {
    const access = await paidOrder();
    await shop.teamOrder(access.number, "label", { priceCents: 1700 });
    return access;
  };

  test.each([
    ["the preparation started", (number: number) => shop.teamOrder(number, "preparing", {})],
    ["it has a label", (number: number) => shop.teamOrder(number, "label", { priceCents: 1700 })],
    ["it was sent", (number: number) => shop.teamOrder(number, "sent", { carrier: "", tracking: "" })],
  ])("ends when %s, and giving up begins", async (_, change) => {
    const access = await paidOrder();
    expect(await shop.show(access)).toMatchObject({ canCancel: true, canWithdraw: false });
    expect(await refusal(await shop.withdraw(access))).toEqual([409, "not_withdrawable"]);
    await change(access.number);
    expect(await shop.show(access)).toMatchObject({ canCancel: false, canWithdraw: true });
    expect(await refusal(await shop.cancel(access))).toEqual([409, "not_cancelable"]);
    expect(await refunds()).toEqual([]);
  });

  test("is not possible once a pickup was handed over", async () => {
    const access = await shop.paidOrder({ delivery: "pickup", expected: { itemsCents: 6500, shippingCents: 0 } });
    expect((await shop.show(access)).canCancel).toBe(true);
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    expect(await shop.show(access)).toMatchObject({ canCancel: false, canWithdraw: true });
  });

  test("comes back when a label is called off before the preparation", async () => {
    const access = await labeled();
    await shop.teamOrder(access.number, "label/cancel", {});
    expect((await shop.show(access)).canCancel).toBe(true);
  });
});

describe("giving up", () => {
  const sent = async () => {
    const access = await paidOrder();
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: "BR1" });
    return access;
  };

  test("is recorded once, confirmed to the customer and told to the team at once", async () => {
    const access = await sent();
    await Promise.all([shop.withdraw(access), shop.withdraw(access)]);
    expect(await shop.show(access)).toMatchObject({
      status: "paid",
      stage: "sent",
      canWithdraw: false,
      withdrawalAskedAt: expect.stringMatching(/^20/),
    });
    expect((await emails()).filter((key) => /gave|Up/i.test(key))).toEqual(["gaveUp-team", "order-gave-up"]);
    expect(await refunds()).toEqual([]);
    expect((await shop.teamList()).orders[0]).toMatchObject({ number: access.number, gaveUp: true });
    expect(await refusal(await shop.withdraw({ ...access, key: "outra" }))).toEqual([404, "not_found"]);
  });

  test.each([
    // In UTC the delivery was already on the 11th.
    ["2026-12-11T02:50:00Z", "2026-12-18T02:59:00Z", true],
    ["2026-12-11T02:50:00Z", "2026-12-18T03:00:00Z", false],
    ["2026-12-10T12:00:00Z", "2026-12-18T02:59:00Z", true],
  ])("of what was delivered at %s is possible at %s: %s", async (deliveredAt, now, possible) => {
    const { rows } = await shop.database.query<{ possible: boolean }>(
      `SELECT ${periodLasts("$2::timestamptz")} AS possible
       FROM (SELECT $1::timestamptz AS delivered_at, NULL::timestamptz AS withdrawal_closed_at) AS orders`,
      [deliveredAt, now],
    );
    expect(rows[0]?.possible).toBe(possible);
  });

  test("ends 7 days after the delivery", async () => {
    const access = await sent();
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    await shop.database.query("UPDATE orders SET delivered_at = now() - interval '6 days'");
    expect((await shop.show(access)).canWithdraw).toBe(true);
    await shop.database.query("UPDATE orders SET delivered_at = now() - interval '8 days 1 minute'");
    expect((await shop.show(access)).canWithdraw).toBe(false);
    expect(await refusal(await shop.withdraw(access))).toEqual([409, "not_withdrawable"]);
  });

  test("has no end while the delivery is not recorded", async () => {
    const access = await sent();
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '90 days', sent_at = now() - interval '80 days'");
    expect(await shop.show(access)).toMatchObject({ canWithdraw: true, withdrawUntil: null });
    expect((await shop.withdraw(access)).status).toBe(200);
  });

  test("set aside tells the customer, and can happen again for 7 more days", async () => {
    const access = await sent();
    await shop.teamOrder(access.number, "delivered", { delivered: true });
    await shop.withdraw(access);
    await shop.database.query("UPDATE orders SET delivered_at = now() - interval '20 days'");
    await shop.teamOrder(access.number, "kept", {});
    expect(await emails()).toContain("order-kept");
    expect(await shop.show(access)).toMatchObject({ withdrawalAskedAt: null, canWithdraw: true });
    expect(await refusal(await shop.team(access.number, "kept", {}))).toEqual([409, "not_now"]);
    expect((await shop.withdraw(access)).status).toBe(200);
    expect((await emails()).filter((key) => key === "order-gave-up")).toHaveLength(2);
  });
});

describe("the team cancels", () => {
  const end = (number: number, stage: string) => shop.team(number, "cancel", { stage });

  test("at any stage, with one refund, one email and a line in the history", async () => {
    for (const [i, stage] of (["paid", "preparing", "sent", "delivered"] as const).entries()) {
      shop = await createTestStore({ stock: 5 });
      const access = await paidOrder();
      if (i > 0) await shop.teamOrder(access.number, "preparing", {});
      if (i > 1) await shop.teamOrder(access.number, "sent", { carrier: "", tracking: "" });
      if (i > 2) await shop.teamOrder(access.number, "delivered", { delivered: true });
      const answers = await Promise.all([end(access.number, stage), end(access.number, stage)]);
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(await shop.show(access)).toMatchObject({ status: "canceled", refund: { state: "done", cents: 8390 } });
      expect(await refunds()).toHaveLength(1);
      expect((await emails()).filter((key) => key.startsWith("order-canceled"))).toEqual(["order-canceled"]);
      expect((await shop.teamOrder(access.number)).history[0]?.changes).toEqual([{ field: "canceled", from: stage, to: true }]);
    }
  });

  test("only what is on their page", async () => {
    const access = await paidOrder();
    await shop.teamOrder(access.number, "sent", { carrier: "", tracking: "" });
    expect(await refusal(await end(access.number, "paid"))).toEqual([409, "changed_elsewhere"]);
    expect(await refusal(await shop.team(access.number, "cancel", {}))).toEqual([409, "changed_elsewhere"]);
    expect(await status()).toBe("paid");
  });

  test("not more than 180 days after the payment", async () => {
    const access = await paidOrder();
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '181 days'");
    expect(await refusal(await end(access.number, "paid"))).toEqual([409, "refund_over"]);
    expect(await status()).toBe("paid");
  });

  test("an order that waits, unless it is paid at that moment", async () => {
    const access = await shop.order();
    await shop.teamOrder(access.number, "cancel", { stage: "awaiting_payment" });
    expect((await shop.show(access)).status).toBe("canceled");
    expect(await refunds()).toEqual([]);
    expect(await refusal(await end(access.number, "canceled"))).toEqual([409, "not_now"]);

    const other = await shop.order();
    shop.gateway.cancel = async () => {
      shop.gateway.last.payment.state = "paid";
    };
    expect(await refusal(await end(other.number, "awaiting_payment"))).toEqual([409, "changed_elsewhere"]);
    expect((await shop.show(other)).status).toBe("paid");
  });

  test("and the units return only when nothing was ever sent", async () => {
    shop = await createTestStore({ test: false });
    const kept = await paidOrder();
    await shop.teamOrder(kept.number, "preparing", {});
    expect(await stocks()).toBe(1);
    await end(kept.number, "preparing");
    expect(await stocks()).toBe(2);

    const back = await paidOrder();
    await shop.teamOrder(back.number, "sent", { carrier: "", tracking: "" });
    await shop.teamOrder(back.number, "returned", {});
    await end(back.number, "preparing");
    expect(await stocks()).toBe(1);
  });
});

describe("the label of a canceled order", () => {
  const labeled = async () => {
    const access = await paidOrder();
    await shop.teamOrder(access.number, "label", { priceCents: 1700 });
    return access;
  };
  const posted = async () => {
    shop.gateway.keeps = false;
    shop.labels.labels.set("me-1", { state: "posted", tracking: "BR1", problem: "" });
    await shop.database.query("UPDATE shipments SET checked_at = NULL");
    await followParcels(shop.store);
    await followParcels(shop.store);
  };

  test("is canceled too, and tried again until the carrier says so", async () => {
    const { number } = await labeled();
    shop.labels.silent = true;
    const after = await shop.teamOrder(number, "cancel", { stage: "paid" });
    expect(after).toMatchObject({ parcelOut: true, shipment: { status: "ready", canceling: true } });
    expect((await shop.teamList()).orders[0]?.number).toBe(number);
    shop.labels.silent = false;
    await followParcels(shop.store);
    expect(shop.labels.labels.get("me-1")?.state).toBe("canceled");
    expect(await shop.teamOrder(number)).toMatchObject({ parcelOut: false, shipment: null });
  });

  test("is canceled after a refund made at Mercado Pago", async () => {
    await labeled();
    shop.gateway.last.payment.state = "refunded";
    await shop.notice(shop.gateway.last.id);
    await followParcels(shop.store);
    expect(shop.labels.labels.get("me-1")?.state).toBe("canceled");
  });

  test("posted anyway is told once to the team, and never to the customer", async () => {
    const { number } = await labeled();
    shop.labels.silent = true;
    await shop.team(number, "cancel", { stage: "paid" });
    shop.labels.silent = false;
    await posted();
    expect((await emails()).filter((key) => /sent|parcelOut|delivered/.test(key))).toEqual(["parcelOut-team"]);
    expect((await shop.teamList()).orders[0]).toMatchObject({ number, parcelOut: true });
    await shop.teamOrder(number, "returned", {});
    expect((await shop.teamList()).orders).toEqual([]);
    expect((await shop.teamOrder(number)).order.status).toBe("canceled");
  });

  test("bought at the same moment as the cancellation does not stay", async () => {
    const access = await paidOrder();
    await Promise.all([shop.cancel(access), shop.team(access.number, "label", { priceCents: 1700 })]);
    await followParcels(shop.store);
    const { order, shipment } = await shop.teamOrder(access.number);
    // Whoever came first wins: a canceled order has no label, and one with a label is not canceled.
    expect(order.status === "canceled" ? shipment : shipment?.status).toBe(order.status === "canceled" ? null : "ready");
    if (order.status === "canceled") for (const { state } of shop.labels.labels.values()) expect(state).toBe("canceled");
  });
});

test("every email leads to WhatsApp with the order's number, and is answered to the store", async () => {
  shop = await createTestStore({ test: false });
  await shop.cancel(await paidOrder());
  await sendEmails(shop.store);
  expect(shop.sent.map(({ to }) => to)).toHaveLength(6);
  for (const { text, html, replyTo } of shop.sent) {
    expect(text).toMatch(/https:\/\/wa\.me\/55\d{10,11}\?text=\S*1001/);
    expect(html).toContain("https://wa.me/55");
    expect(replyTo).toBe("loja@romantize.test");
  }
});
