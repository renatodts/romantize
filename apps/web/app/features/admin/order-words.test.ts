import type { Order, TeamOrder, TeamShipment } from "@romantize/core";
import { expect, test } from "vitest";
import { placeName, stepsOf } from "./order-words.ts";
import { describeChange, logTitle } from "./words.ts";

const steps = (order: Partial<Order>, shipment?: Partial<TeamShipment>) =>
  stepsOf({ order: { status: "paid", stage: "paid", pickup: false, ...order }, shipment: shipment ?? null } as TeamOrder);

test("offers only what fits where the order is", () => {
  expect(steps({})).toEqual(["preparing", "label", "sent", "gaveUp", "cancel"]);
  expect(steps({ stage: "preparing" })).toEqual(["label", "sent", "gaveUp", "cancel"]);
  expect(steps({ stage: "preparing", pickup: true })).toEqual(["delivered", "gaveUp", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "ready" })).toEqual(["print", "sent", "unlabel", "gaveUp", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "buying" })).toEqual(["label", "sent", "unlabel", "gaveUp", "cancel"]);
  expect(steps({ stage: "preparing" }, { status: "ready", canceling: true })).toEqual(["sent", "gaveUp", "cancel"]);
  expect(steps({ stage: "sent" }, { status: "posted" })).toEqual(["delivered", "correct", "returned", "gaveUp", "cancel"]);
  expect(steps({ stage: "undelivered" }, { status: "undelivered" })).toEqual(["delivered", "returned", "gaveUp", "cancel"]);
  expect(steps({ stage: "delivered", withdrawalAskedAt: "2026-12-22T10:00:00Z" }, { status: "delivered" })).toEqual([
    "undelivered",
    "kept",
    "cancel",
  ]);
  expect(stepsOf({ order: { status: "canceled", stage: null }, shipment: null, refundByHand: true } as TeamOrder)).toEqual(["refunded"]);
  expect(steps({ status: "awaiting_payment", stage: null })).toEqual(["cancel"]);
  expect(steps({ status: "canceled", stage: null })).toEqual([]);
  expect(steps({ status: "canceled", stage: null }, { status: "posted" })).toEqual(["returned"]);
  expect(steps({ status: "canceled", stage: null }, { status: "ready" })).toEqual([]);
  // Money received outside goes back by hand.
  const canceled = { order: { status: "canceled", stage: null, pickup: false } as Order, shipment: null };
  expect(stepsOf({ ...canceled, refundByHand: true } as TeamOrder)).toEqual(["refunded"]);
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
  expect(describeChange({ field: "gaveUp", from: null, to: "2026-12-20" }, "order")).toBe("cancelamento pedido pelo cliente em 20/12/2026");
  expect(describeChange({ field: "gaveUp", from: true, to: false }, "order")).toBe("o cliente vai ficar com o pedido");
  expect(describeChange({ field: "shippingByCustomer", from: null, to: 1890 }, "order")).toBe("frete da entrega por conta do cliente: R$ 18,90");
  expect(describeChange({ field: "returnByCustomer", from: null, to: 0 }, "order")).toBe("frete da volta pago pelo cliente, por fora");
});
