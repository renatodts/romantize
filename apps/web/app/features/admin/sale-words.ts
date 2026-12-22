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

/** The message that takes the link to the customer. */
export function saleMessage({ name, link, received }: Pick<TeamSale, "name" | "link" | "received">) {
  const hello = name ? `Olá, ${name.split(" ")[0]}!` : "Olá!";
  return received
    ? `${hello} Recebemos o seu pagamento. Complete os dados da entrega por aqui: ${link}`
    : `${hello} Aqui está a sua compra na Romantize. Confira, complete os seus dados e pague por aqui: ${link}`;
}

const types: Record<string, string> = {
  "contact.changed": "Contato",
  "contact.deleted": "Contato apagado",
  "sale.won": "Venda ganha",
  "sale.lost": "Venda perdida",
  "order.changed": "Pedido",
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
