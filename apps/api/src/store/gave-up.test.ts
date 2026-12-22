import { beforeEach, describe, expect, test } from "vitest";
import { createTestStore, refusal } from "./store.testing.ts";

let shop: Awaited<ReturnType<typeof createTestStore>>;
beforeEach(async () => {
  shop = await createTestStore();
});

/** A day in São Paulo, counted from today. */
const day = async (days: number) => {
  const { rows } = await shop.database.query<{ day: string }>(
    "SELECT to_char((now() AT TIME ZONE 'America/Sao_Paulo')::date + $1::integer, 'YYYY-MM-DD') AS day",
    [days],
  );
  return rows[0]?.day ?? "";
};
const confirmations = async () =>
  (await shop.database.query("SELECT 1 FROM outbox_emails WHERE key LIKE 'order-gave-up:%'")).rows.length;
const refused = [400, "invalid", { day: "invalid" }];

describe("a customer who wrote to give up", () => {
  test("is recorded once, confirmed to them, and waits for the team", async () => {
    const access = await shop.paidOrder();
    const form = { day: await day(0) };
    const answers = await Promise.all([shop.team(access.number, "gave-up", form), shop.team(access.number, "gave-up", form)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await confirmations()).toBe(1);
    expect(await shop.show(access)).toMatchObject({ status: "paid", withdrawalAskedAt: expect.stringMatching(/^20/) });
    expect((await shop.teamList())[0]).toMatchObject({ number: access.number, askedAt: expect.stringMatching(/^20/) });
    expect((await shop.teamOrder(access.number)).history[0]?.changes).toEqual([{ field: "gaveUp", from: null, to: form.day }]);
    expect(await shop.count("refunds")).toBe(0);
  });

  test("again for the same day, after keeping the order, is confirmed again", async () => {
    const { number } = await shop.paidOrder();
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '3 days'");
    for (let i = 0; i < 2; i++) {
      await shop.teamOrder(number, "gave-up", { day: await day(-1) });
      await shop.teamOrder(number, "kept", {});
    }
    expect(await confirmations()).toBe(2);
    expect((await shop.database.query("SELECT 1 FROM outbox_emails WHERE key LIKE 'order-kept:%'")).rows).toHaveLength(2);
  });

  test("counts by the day of the message, from the payment to 7 days after the delivery", async () => {
    const { number } = await shop.paidOrder();
    await shop.database.query("UPDATE orders SET paid_at = now() - interval '20 days', sent_at = now(), delivered_at = now() - interval '9 days'");
    for (const days of [1, -1, -21]) {
      expect(await refusal(await shop.team(number, "gave-up", { day: await day(days) }))).toEqual(refused);
    }
    // The last day of the period, two days ago.
    const { order } = await shop.teamOrder(number, "gave-up", { day: await day(-2) });
    expect(order.withdrawalAskedAt?.slice(0, 10)).toBe(await day(-2));
  });

  test("needs a day that exists and a paid order", async () => {
    const { number } = await shop.paidOrder();
    expect(await refusal(await shop.team(number, "gave-up", { day: "2026-02-30" }))).toEqual(refused);
    expect(await refusal(await shop.team(number, "gave-up", {}))).toEqual([400, "invalid", { day: "required" }]);
    const waiting = await shop.order();
    expect(await refusal(await shop.team(waiting.number, "gave-up", { day: await day(0) }))).toEqual([409, "not_now"]);
  });
});

describe("an order whose customer asked to cancel", () => {
  const blocked = [409, "asked_to_cancel"];
  const asked = async () => {
    const access = await shop.paidOrder();
    await shop.teamOrder(access.number, "gave-up", { day: await day(0) });
    return access;
  };

  test("is not prepared, labelled or sent, and nothing changes or is paid", async () => {
    const { number } = await asked();
    const before = await shop.teamOrder(number);
    expect(await refusal(await shop.team(number, "preparing", {}))).toEqual(blocked);
    expect(await refusal(await shop.team(number, "label", { priceCents: 9_999_999 }))).toEqual(blocked);
    expect(await refusal(await shop.team(number, "sent", { carrier: "Jadlog", tracking: "" }))).toEqual(blocked);
    expect(await shop.teamOrder(number)).toEqual(before);
    expect(await shop.count("shipments")).toBe(0);
  });

  test("does not pay a label that was being bought when the request came", async () => {
    const { number } = await shop.paidOrder();
    const add = shop.labels.add.bind(shop.labels);
    shop.labels.add = async (request) => {
      await shop.teamOrder(number, "gave-up", { day: await day(0) });
      return add(request);
    };
    expect(await refusal(await shop.team(number, "label", { priceCents: 9_999_999 }))).toEqual([409, "not_now"]);
    expect((await shop.teamOrder(number)).shipment).toMatchObject({ status: "buying" });
  });

  test("is refused too when it was already being prepared", async () => {
    const { number } = await shop.paidOrder();
    await shop.teamOrder(number, "preparing", {});
    await shop.teamOrder(number, "gave-up", { day: await day(0) });
    expect(await refusal(await shop.team(number, "preparing", {}))).toEqual(blocked);
  });

  test("goes on once the order is kept", async () => {
    const { number } = await asked();
    await shop.teamOrder(number, "kept", {});
    expect((await shop.teamOrder(number, "preparing", {})).order.stage).toBe("preparing");
  });

  test("is recorded as sent when someone says that the parcel had left, and its code can be corrected", async () => {
    const { number } = await asked();
    const sent = await shop.teamOrder(number, "sent", { carrier: "Jadlog", tracking: "", despite: true });
    expect(sent.card).toMatchObject({ column: "canceling", stage: "sent", askedAt: expect.stringMatching(/^20/) });
    const corrected = await shop.teamOrder(number, "sent", { carrier: "Jadlog", tracking: "X1" });
    expect(corrected.shipment?.tracking).toBe("X1");
  });
});
