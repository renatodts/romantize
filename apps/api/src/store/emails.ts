import { formatDay, formatPrice, keptCosts, type Order, orderQuestion, paidWith, readyIn, refundTime, whatsappUrl, workingDays } from "@romantize/core";

export interface Email {
  subject: string;
  html: string;
  text: string;
}

export type Block = { title: string } | { text: string } | { code: string } | { link: string; url: string };

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const asText = (text: string) => text.replace(/[&<>"']/g, (sign) => escapes[sign] ?? sign);

/** What every email about an order may tell. */
export interface Letter {
  order: Order;
  /** Opens the order. */
  link: string;
  /** Digits only. */
  storeWhatsapp: string;
  /** As people write it. */
  customerWhatsapp: string;
}

/** `received`: the money came without the site, for the sale of this order. `settled`: the payment came late, for a sale that no longer waited for it. `no_units`: it came when the candles had ended. `outside`: the money was returned at the gateway. */
export type CanceledWhy = "unpaid" | "received" | "team" | "settled" | "no_units" | "outside";

function write(order: Order, subject: string, blocks: Block[]): Email {
  if (!order.test) return compose(subject, blocks);
  return compose(`[Teste] ${subject}`, [{ text: "Compra de teste: nada foi cobrado e nada será enviado." }, ...blocks]);
}

/** The same blocks as HTML and as plain text. Everything from outside goes through `asText`. */
export function compose(subject: string, all: Block[]): Email {
  const html = all.map((block) => {
    if ("title" in block) return `<h1 style="margin:0 0 20px;font-size:22px;font-weight:400">${asText(block.title)}</h1>`;
    if ("code" in block) {
      return `<p style="margin:0 0 16px;padding:12px;background:#f7f3ee;font:13px/1.5 monospace;word-break:break-all">${asText(block.code)}</p>`;
    }
    if ("url" in block) {
      return `<p style="margin:24px 0"><a href="${asText(block.url)}" style="display:inline-block;padding:14px 24px;background:#473228;color:#f7f3ee;text-decoration:none">${asText(block.link)}</a></p>`;
    }
    return `<p style="margin:0 0 16px">${asText(block.text).replaceAll("\n", "<br>")}</p>`;
  });
  const text = all.map((block) => {
    if ("title" in block) return block.title;
    if ("code" in block) return block.code;
    return "url" in block ? `${block.link}: ${block.url}` : block.text;
  });
  return {
    subject,
    html: `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="margin:0;background:#ffffff"><div style="max-width:520px;margin:0 auto;padding:32px 24px;color:#473228;font:15px/1.6 'Segoe UI',Helvetica,Arial,sans-serif"><p style="margin:0 0 28px;font-size:18px;letter-spacing:1px">Romantize</p>${html.join("")}</div></body></html>`,
    text: `${text.join("\n\n")}\n`,
  };
}

function summary(order: Order) {
  const { items, pickup, shipping, discountCents, shippingCents, totalCents } = order;
  return [
    ...items.map(({ name, size, quantity, priceCents }) => `${quantity} × ${name}, ${size}: ${formatPrice(priceCents * quantity)}`),
    ...(discountCents ? [`Desconto combinado: menos ${formatPrice(discountCents)}`] : []),
    pickup ? `${shipping.name}: grátis` : `Entrega, ${shipping.name}: ${formatPrice(shippingCents)}`,
    `Total: ${formatPrice(totalCents)}`,
    ...(order.status === "paid" ? [`Pago com ${paidWith(order)}`] : []),
  ].join("\n");
}

/** How the candles reach the customer, once the order is paid. */
function delivery({ pickup, shipping, address }: Order) {
  if (pickup) return `${shipping.name}, ${readyIn(shipping.days)}. O lugar e o horário a gente combina pelo WhatsApp.`;
  return `Entrega em até ${workingDays(shipping.days)}, neste endereço:\n${address.join("\n")}`;
}

/** Closes every email to a customer. */
const contact = ({ order, storeWhatsapp }: Letter): Block[] => [
  { text: "Se precisar de ajuda, responda a este email ou fale com a gente:" },
  { link: "Falar no WhatsApp", url: whatsappUrl(storeWhatsapp, orderQuestion(order.number)) },
];

/** Closes every email to the team. */
const customerOf = ({ order, customerWhatsapp }: Letter): Block[] => [
  { text: `${order.name}\n${order.email}\n${customerWhatsapp}` },
  {
    link: "Falar com o cliente no WhatsApp",
    url: whatsappUrl(customerWhatsapp.replace(/\D/g, ""), `Olá! Falamos da Romantize, sobre o pedido ${order.number}.`),
  },
];

export const receivedEmail = (letter: Letter) =>
  write(letter.order, `Recebemos seu pedido ${letter.order.number}`, [
    { title: `Recebemos seu pedido ${letter.order.number}` },
    { text: summary(letter.order) },
    ...(letter.order.pix
      ? [
          {
            text: "Para concluir, pague com o Pix copia e cola. Ele vale por uma hora, e as velas ficam reservadas enquanto isso.",
          },
          { code: letter.order.pix.code },
        ]
      : [{ text: "As velas ficam reservadas por uma hora. Na página do pedido você paga e acompanha." }]),
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);

export const paidEmail = (letter: Letter) =>
  write(letter.order, `Pagamento confirmado, pedido ${letter.order.number}`, [
    { title: "Pagamento confirmado" },
    { text: summary(letter.order) },
    { text: delivery(letter.order) },
    {
      text: "Se mudar de ideia, você pode desistir da compra até 7 dias depois de receber: peça o cancelamento na página do pedido, responda a este email ou fale com a gente no WhatsApp.",
    },
    { link: "Acompanhar o pedido", url: letter.link },
    ...contact(letter),
  ]);

export const teamEmail = (letter: Letter, stockShort: boolean) =>
  write(letter.order, `Novo pedido pago: ${letter.order.number}`, [
    { title: `Pedido ${letter.order.number} pago` },
    ...(stockShort ? [{ text: "Atenção: não havia mais todas as unidades no estoque. Fale com o cliente." }] : []),
    { text: summary(letter.order) },
    {
      text: letter.order.pickup
        ? "Retirada: combine o lugar e o horário pelo WhatsApp."
        : letter.order.address.join("\n"),
    },
    ...customerOf(letter),
  ]);

/** Of money received without the site, which people arrange among themselves. */
const byHand = "como combinarmos com você pelo WhatsApp.";

/** How much of the money goes back, when the customer pays something of the order that ended. */
function partOf({ refund, payment }: Order) {
  const costs = refund ? keptCosts(refund.kept) : [];
  if (!refund || costs.length === 0) return null;
  const list = costs.map(([name, cents]) => `${name}: ${formatPrice(cents)}`).join("\n");
  const way = payment === "outside" ? byHand : `pelo mesmo meio do pagamento. ${refundTime(payment)}`;
  return { amount: formatPrice(refund.cents), costs: `Descontamos do valor pago:\n${list}`, way };
}

const money = {
  unpaid: "Nada foi cobrado neste pedido.",
  received: "Recebemos o seu pagamento, combinado pelo WhatsApp. Por isso encerramos este pedido, que ainda esperava o pagamento pelo site. Você não precisa pagar mais nada por aqui.",
  team: `Cancelamos o seu pedido e vamos devolver todo o valor, pelo mesmo meio do pagamento. ${refundTime()}`,
  settled: `O pagamento chegou depois do prazo, e esta compra já tinha sido resolvida de outra forma. Vamos devolver todo o valor, pelo mesmo meio do pagamento. ${refundTime()}`,
  no_units: `O pagamento chegou depois do prazo, quando as velas já tinham acabado. Vamos devolver todo o valor, pelo mesmo meio do pagamento. ${refundTime()}`,
  outside: "O valor pago já foi devolvido, pelo mesmo meio do pagamento.",
} satisfies Record<CanceledWhy, string>;

/** `saleLink` opens the sale again, for the customer to finish it once its money was received. */
export const canceledEmail = (letter: Letter, why: CanceledWhy, saleLink?: string) => {
  const part = partOf(letter.order);
  return write(letter.order, `Pedido ${letter.order.number} cancelado`, [
    { title: `Pedido ${letter.order.number} cancelado` },
    ...(part
      ? [
          { text: `Cancelamos o seu pedido e vamos devolver ${part.amount}, ${part.way}` },
          { text: part.costs },
        ]
      : [{ text: letter.order.payment === "outside" ? `Cancelamos o seu pedido e vamos devolver todo o valor, ${byHand}` : money[why] }]),
    ...(saleLink
      ? [
          { text: "Falta só confirmar os seus dados e a entrega, para prepararmos as velas:" },
          { link: "Confirmar a compra", url: saleLink },
        ]
      : [{ text: summary(letter.order) }, { link: "Ver o pedido", url: letter.link }]),
    ...contact(letter),
  ]);
};

export const returnedEmail = (letter: Letter, cents: number, isPart: boolean) => {
  const part = isPart ? partOf(letter.order) : null;
  return write(letter.order, `Dinheiro devolvido, pedido ${letter.order.number}`, [
    { title: "Dinheiro devolvido" },
    { text: `Devolvemos ${formatPrice(cents)} do pedido ${letter.order.number}${letter.order.payment === "outside" ? ", como combinamos." : `, pelo mesmo meio do pagamento. ${refundTime()}`}` },
    ...(letter.order.status === "paid"
      ? [{ text: "Era um pagamento repetido. O seu pedido continua valendo, e nada muda nele." }]
      : []),
    ...(part ? [{ text: part.costs }] : []),
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);
};

/** Again for each code, because one may come later or be corrected. */
export const sentEmail = (letter: Letter) => {
  const { number, tracking, address } = letter.order;
  return write(letter.order, `Seu pedido ${number} foi enviado`, [
    { title: "Seu pedido foi enviado" },
    {
      text: [
        `Vai por ${tracking?.carrier}.`,
        tracking?.code ? `Código de rastreio: ${tracking.code}` : "Ainda não temos um código de rastreio.",
      ].join("\n"),
    },
    ...(tracking?.url ? [{ link: "Rastrear a entrega", url: tracking.url }] : []),
    { text: `Para este endereço:\n${address.join("\n")}` },
    { link: "Acompanhar o pedido", url: letter.link },
    ...contact(letter),
  ]);
};

export const deliveredEmail = (letter: Letter) => {
  const { number, pickup, withdrawUntil, withdrawalAskedAt } = letter.order;
  return write(letter.order, `Pedido ${number} ${pickup ? "retirado" : "entregue"}`, [
    { title: pickup ? "Pedido retirado" : "Pedido entregue" },
    {
      text: pickup
        ? "Registramos que você retirou o seu pedido. Obrigado!"
        : "A entrega foi concluída. Se o pacote não chegou até você, fale com a gente.",
    },
    ...(withdrawUntil && !withdrawalAskedAt
      ? [{ text: `Se mudar de ideia, você pode desistir da compra até ${formatDay(withdrawUntil)}: peça o cancelamento na página do pedido, responda a este email ou fale com a gente no WhatsApp.` }]
      : []),
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);
};

/** The law asks for this answer at once. How much goes back is told when the team decides it. */
export const gaveUpEmail = (letter: Letter) =>
  write(letter.order, `Cancelamento em andamento, pedido ${letter.order.number}`, [
    { title: "Seu cancelamento está em andamento" },
    {
      text: `Recebemos o seu pedido para cancelar a compra ${letter.order.number}. A nossa equipe já está cuidando disso e fala com você para combinar a devolução do dinheiro e, se as velas já saíram daqui, a volta delas.`,
    },
    { text: "Quando o cancelamento terminar, você recebe outro email." },
    { text: summary(letter.order) },
    { link: "Acompanhar o pedido", url: letter.link },
    ...contact(letter),
  ]);

export const keptEmail = (letter: Letter) =>
  write(letter.order, `Seu pedido ${letter.order.number} continua valendo`, [
    { title: "Seu pedido continua valendo" },
    {
      text: "Registramos que você vai ficar com o pedido, e o cancelamento não vai acontecer. Se não foi isso que combinamos, peça o cancelamento de novo na página do pedido, responda a este email ou fale com a gente no WhatsApp.",
    },
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);

const teamParts = {
  gaveUp: {
    subject: "Pedido de cancelamento",
    title: "O cliente pediu o cancelamento",
    text: "Combine a volta das velas, se elas já saíram. Depois, cancele o pedido no painel para devolver o dinheiro.",
  },
  undelivered: {
    subject: "Entrega não realizada",
    title: "A transportadora não conseguiu entregar",
    text: "Fale com o cliente e com a transportadora. Quando o pacote voltar, marque no painel para enviar de novo.",
  },
  parcelOut: {
    subject: "Pacote de pedido cancelado",
    title: "O pacote de um pedido cancelado foi postado",
    text: "O pedido já tinha sido cancelado, mas o pacote está a caminho. Fale com a transportadora e com o cliente. Quando ele voltar, marque no painel.",
  },
};

export type TeamNotice = keyof typeof teamParts;

export const teamNoticeEmail = (letter: Letter, notice: TeamNotice, panel: string) => {
  const { subject, title, text } = teamParts[notice];
  return write(letter.order, `${subject}: pedido ${letter.order.number}`, [
    { title },
    { text },
    { text: summary(letter.order) },
    { link: "Abrir no painel", url: panel },
    ...customerOf(letter),
  ]);
};

const teamReasons = {
  unpaid: "",
  received: "",
  team: "",
  settled: "O pagamento chegou depois do prazo, e a venda já tinha outro pedido, foi perdida ou foi paga por fora. A loja já pediu a devolução de todo o valor.",
  no_units: "O pagamento chegou depois do prazo e não havia mais unidades. A loja já pediu a devolução de todo o valor.",
  outside: "O valor foi devolvido direto no Mercado Pago. O estoque ficou como estava: confira a contagem.",
} satisfies Record<CanceledWhy, string>;

export const teamCanceledEmail = (letter: Letter, why: CanceledWhy) =>
  write(letter.order, `Pedido cancelado: ${letter.order.number}`, [
    { title: `Pedido ${letter.order.number} cancelado` },
    { text: `${teamReasons[why]} Não envie este pedido.` },
    { text: summary(letter.order) },
    ...customerOf(letter),
  ]);

export const lateRefundEmail = (letter: Letter, cents: number) =>
  write(letter.order, `Devolução parada: pedido ${letter.order.number}`, [
    { title: "Uma devolução não terminou" },
    {
      text: `A loja tenta devolver ${formatPrice(cents)} do pedido ${letter.order.number} há mais de um dia, e o Mercado Pago ainda não confirmou. Confira o saldo da conta e a venda no Mercado Pago. A loja continua tentando.`,
    },
    ...customerOf(letter),
  ]);

/** The store does not know whether a part went back, so it does not ask again. */
export const refundByHandEmail = (letter: Letter, cents: number, panel: string) =>
  write(letter.order, `Devolva pelo Mercado Pago: pedido ${letter.order.number}`, [
    { title: "Uma devolução precisa de vocês" },
    {
      text: `O cliente do pedido ${letter.order.number} deve receber ${formatPrice(cents)} de volta no total, e a loja não conseguiu confirmar essa devolução. Para não devolver duas vezes, ela parou de pedir.`,
    },
    {
      text: `Abra a venda no Mercado Pago e veja quanto já voltou para o cliente. Se faltar, devolva a diferença por lá. Quando o total devolvido for ${formatPrice(cents)}, marque no painel, na página do pedido.`,
    },
    { link: "Abrir no painel", url: panel },
    ...customerOf(letter),
  ]);
