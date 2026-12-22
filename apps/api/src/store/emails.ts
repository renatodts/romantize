import { formatPrice, type Order, orderQuestion, paidWith, readyIn, refundTime, whatsappUrl, workingDays } from "@romantize/core";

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

/** `no_units`: the payment came when the candles had ended. `outside`: the money was returned at the gateway. */
export type CanceledWhy = "unpaid" | "asked" | "no_units" | "outside";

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
  const { items, pickup, shipping, shippingCents, totalCents } = order;
  return [
    ...items.map(({ name, size, quantity, priceCents }) => `${quantity} × ${name}, ${size}: ${formatPrice(priceCents * quantity)}`),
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

const money = {
  unpaid: "Nada foi cobrado.",
  asked: `Vamos devolver todo o valor, pelo mesmo meio do pagamento. ${refundTime()}`,
  no_units: `O pagamento chegou depois do prazo, quando as velas já tinham acabado. Vamos devolver todo o valor, pelo mesmo meio do pagamento. ${refundTime()}`,
  outside: "O valor pago já foi devolvido, pelo mesmo meio do pagamento.",
} satisfies Record<CanceledWhy, string>;

export const canceledEmail = (letter: Letter, why: CanceledWhy) =>
  write(letter.order, `Pedido ${letter.order.number} cancelado`, [
    { title: `Pedido ${letter.order.number} cancelado` },
    { text: money[why] },
    { text: summary(letter.order) },
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);

export const returnedEmail = (letter: Letter, cents: number) =>
  write(letter.order, `Dinheiro devolvido, pedido ${letter.order.number}`, [
    { title: "Dinheiro devolvido" },
    { text: `Devolvemos ${formatPrice(cents)} do pedido ${letter.order.number}, pelo mesmo meio do pagamento. ${refundTime()}` },
    ...(letter.order.status === "paid"
      ? [{ text: "Era um pagamento repetido. O seu pedido continua valendo, e nada muda nele." }]
      : []),
    { link: "Ver o pedido", url: letter.link },
    ...contact(letter),
  ]);

const teamReasons = {
  unpaid: "",
  asked: "O cliente cancelou pela página do pedido. A loja já pediu a devolução de todo o valor.",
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
