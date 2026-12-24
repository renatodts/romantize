import type { IntegrationMessage, SaleProblem, TeamSale } from "@romantize/core";

/** What the team has to do about a sale. */
export const saleProblems: Record<SaleProblem, string> = {
  sold_out: "Não há mais velas suficientes. Conte o estoque ou combine outra vela com o cliente.",
  not_for_sale: "Uma das velas saiu do site, ou a loja está parada. O link diz para o cliente falar com vocês.",
  link_expired: "O link venceu, porque passaram 30 dias. Salve a venda de novo no CRM para renovar.",
  changed_after_order: "A venda mudou no CRM depois de paga. O pedido ficou como estava: confira se é preciso mudar algo.",
  refund_due: "O dinheiro foi recebido e a venda foi perdida. Devolva ao cliente e marque aqui.",
};

/** What is to pay, before a shipping that nobody agreed on. */
export const saleTotal = ({ itemsCents, discountCents, shippingCents }: TeamSale) => itemsCents - discountCents + (shippingCents ?? 0);

const types: Record<string, string> = {
  "contact.changed": "Contato",
  "contact.deleted": "Contato apagado",
  "sale.won": "Venda ganha",
  "sale.lost": "Venda perdida",
  "sale.requested": "Pedido de venda",
  "sale.loss_requested": "Pedido de venda perdida",
  "order.changed": "Pedido",
  "team.changed": "Mudança na equipe",
  "message.requested": "Pedido de mensagem",
  "message.changed": "Envio de mensagem",
};

const results: Record<IntegrationMessage["result"], string> = {
  applied: "Aplicada",
  ignored: "Nada a mudar",
  refused: "Recusada",
  sent: "Entregue",
  simulated: "Simulada",
  failed: "Não entregue",
};

const directions: Record<IntegrationMessage["direction"], string> = {
  in: "Recebida",
  read: "Achada na releitura",
  out: "Enviada",
};

/** One message, in words. */
export function describeMessage({ type, subject, direction, result, problem }: IntegrationMessage) {
  return {
    title: `${types[type] ?? "Mensagem desconhecida"} ${subject}`.trim(),
    way: directions[direction],
    result: results[result],
    problem: result === "refused" ? `Campo errado: ${problem}` : problem,
    bad: result === "refused" || result === "failed",
  };
}
