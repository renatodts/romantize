import type { OrderStage, OrderStatus, OrderView, TeamOrder, TeamShipment } from "@romantize/core";

export const viewNames: Record<OrderView, string> = {
  todo: "Para cuidar",
  sent: "Enviados",
  done: "Concluídos",
  unpaid: "Sem pagamento",
  all: "Todos",
};

const statusNames: Record<Exclude<OrderStatus, "paid">, string> = {
  awaiting_payment: "Aguardando pagamento",
  expired: "Não foi pago a tempo",
  canceled: "Cancelado",
};

const stageNames: Record<OrderStage, string> = {
  paid: "Pago, a preparar",
  preparing: "Em preparo",
  sent: "Enviado",
  undelivered: "Entrega não realizada",
  delivered: "Entregue",
};

interface Place {
  status: OrderStatus;
  stage: OrderStage | null;
  pickup: boolean;
}

/** Where an order is, for the team. */
export function placeName({ status, stage, pickup }: Place) {
  if (status !== "paid") return statusNames[status];
  if (pickup && stage === "delivered") return "Retirado";
  return stageNames[stage ?? "paid"];
}

export type Step = "preparing" | "label" | "print" | "unlabel" | "sent" | "correct" | "delivered" | "undelivered" | "returned" | "gaveUp" | "kept" | "refunded" | "cancel";

/** What the team can do with an order now, the most likely first. */
export function stepsOf({ order: { status, stage, pickup, withdrawalAskedAt }, shipment, refundByHand }: TeamOrder): Step[] {
  const steps: Step[] = [];
  const isOut = shipment?.status === "posted" || shipment?.status === "undelivered";
  if (stage === "paid" || stage === "preparing") {
    if (shipment?.status === "ready" && !shipment.canceling) steps.push("print");
    if (stage === "paid") steps.push("preparing");
    if (pickup) steps.push("delivered");
    // A label that is not ready is bought again, which goes on from where it stopped.
    else if (shipment?.canceling || shipment?.status === "ready") steps.push("sent");
    else steps.push("label", "sent");
    if (shipment && !shipment.canceling) steps.push("unlabel");
  }
  if (stage === "sent") steps.push("delivered", "correct");
  if (stage === "undelivered") steps.push("delivered");
  if (stage === "delivered") steps.push("undelivered");
  if (isOut && (status === "canceled" || stage === "sent" || stage === "undelivered")) steps.push("returned");
  if (withdrawalAskedAt) steps.push("kept");
  else if (status === "paid") steps.push("gaveUp");
  if (refundByHand) steps.push("refunded");
  if (status === "paid" || status === "awaiting_payment") steps.push("cancel");
  return steps;
}

/** Where a label bought here is. */
export function labelName({ status, provider, canceling }: TeamShipment) {
  const kind = provider === "simulated" ? " (simulada)" : "";
  if (canceling) return `Cancelando${kind}`;
  const names = { buying: "Ainda não está pronta", ready: "Pronta", posted: "Usada", undelivered: "Usada", delivered: "Usada" };
  return `${names[status]}${kind}`;
}
