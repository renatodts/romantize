import { formatPrice, type IntegrationMessage, type SaleProblem, type SaleState, type SaleView, type TeamSale } from "@romantize/core";

export const saleViewNames: Record<SaleView, string> = {
  open: "Em aberto",
  ordered: "Viraram pedido",
  lost: "Perdidas",
};

export const saleStateNames: Record<SaleState, string> = {
  waiting: "Esperando completar",
  paying: "Esperando o pagamento",
  ordered: "Virou pedido",
  canceled: "Perdida",
};

/** What the team has to do about a sale. */
export const saleProblems: Record<SaleProblem, string> = {
  sold_out: "Não há mais velas suficientes. Conte o estoque ou combine outra vela com o cliente.",
  not_for_sale: "Uma das velas saiu do site, ou a loja está parada. O link diz para o cliente falar com vocês.",
  link_expired: "O link venceu, porque passaram 30 dias. Salve a venda de novo no superbaileys para renovar.",
  changed_after_order: "A venda mudou no superbaileys depois de paga. O pedido ficou como estava: confira se é preciso mudar algo.",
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

export function saleMoney(sale: TeamSale) {
  const discount = sale.discountCents ? `, com ${formatPrice(sale.discountCents)} de desconto` : "";
  const total = `${formatPrice(saleTotal(sale))}${discount}`;
  if (sale.shippingCents) return `${total}, com ${formatPrice(sale.shippingCents)} de frete`;
  if (sale.received) return total;
  return sale.shippingCents === 0 ? `${total}, com frete grátis` : `${total}, mais o frete`;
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
