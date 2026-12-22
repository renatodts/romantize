import type { Order, TeamOrder, TeamShipment } from "@romantize/core";
import { expect, test } from "vitest";
import { placeName, stepsOf } from "./order-words.ts";
import { describeChange, logTitle } from "./words.ts";

const steps = (order: Partial<Order>, shipment?: Partial<TeamShipment>) =>
  stepsOf({ order: { status: "paid", stage: "paid", pickup: false, ...order }, shipment: shipment ?? null } as TeamOrder);

test("offers only what fits where the order is", () => {
  expect(steps({})).toEqual(["preparing", "label", "sent", "cancel"]);
  expect(steps({ stage: "preparing" })).toEqual(["label", "sent", "cancel"]);
  expect(steps({ stage: "preparing", pickup: true })).toEqual(["delivered", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "ready" })).toEqual(["print", "sent", "unlabel", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "buying" })).toEqual(["label", "sent", "unlabel", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "ready", canceling: true })).toEqual(["sent", "cancel"]);
  expect(steps({ stage: "sent" }, { status: "posted" })).toEqual(["delivered", "correct", "returned", "cancel"]);
  expect(steps({ stage: "undelivered" }, { status: "undelivered" })).toEqual(["delivered", "returned", "cancel"]);
  expect(steps({ stage: "delivered", withdrawalAskedAt: "2026-12-22T10:00:00Z" }, { status: "delivered" })).toEqual([
    "undelivered",
    "kept",
    "cancel",
  ]);
  expect(steps({ status: "awaiting_payment", stage: null })).toEqual(["cancel"]);
  expect(steps({ status: "canceled", stage: null })).toEqual([]);
  expect(steps({ status: "canceled", stage: null }, { status: "posted" })).toEqual(["returned"]);
  expect(steps({ status: "canceled", stage: null }, { status: "ready" })).toEqual([]);
  // Money received outside goes back by hand.
  const canceled = { order: { status: "canceled", stage: null, pickup: false } as Order, shipment: null };
  expect(stepsOf({ ...canceled, refundDue: true } as TeamOrder)).toEqual(["refunded"]);
});

test("names where an order is", () => {
  expect(placeName({ status: "expired", stage: null, pickup: false })).toBe("Não foi pago a tempo");
  expect(placeName({ status: "paid", stage: "delivered", pickup: true })).toBe("Retirado");
  expect(placeName({ status: "paid", stage: "delivered", pickup: false })).toBe("Entregue");
});

test("the history says what was done", () => {
  expect(logTitle({ area: "order", subject: "1001", at: "", by: "", changes: [] })).toBe("Pedido 1001");
  expect(describeChange({ field: "sent", from: null, to: "AA1" }, "order")).toBe("enviado: AA1");
  expect(describeChange({ field: "sent", from: "", to: "AA1" }, "order")).toBe("envio corrigido: AA1");
  expect(describeChange({ field: "delivered", from: true, to: false }, "order")).toBe("entrega desfeita");
  expect(logTitle({ area: "sale", subject: "deal_88", at: "", by: "", changes: [] })).toBe("Venda deal_88");
  expect(describeChange({ field: "received", from: false, to: true }, "sale")).toBe("marcou o pagamento como recebido");
});
