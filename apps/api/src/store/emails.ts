import { formatPrice, type Order, paidWith, readyIn, workingDays } from "@romantize/core";

export interface Email {
  subject: string;
  html: string;
  text: string;
}

type Block = { title: string } | { text: string } | { code: string } | { link: string; url: string };

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const asText = (text: string) => text.replace(/[&<>"']/g, (sign) => escapes[sign] ?? sign);

/** The same blocks as HTML and as plain text. Everything from outside goes through `asText`. */
function write(order: Order, subject: string, blocks: Block[]): Email {
  const all: Block[] = [
    ...(order.test ? [{ text: "Compra de teste: nada foi cobrado e nada será enviado." }] : []),
    ...blocks,
  ];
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
    subject: order.test ? `[Teste] ${subject}` : subject,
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

const help = "Se precisar de ajuda, responda a este email ou fale com a gente no WhatsApp.";

export const receivedEmail = (order: Order, link: string) =>
  write(order, `Recebemos seu pedido ${order.number}`, [
    { title: `Recebemos seu pedido ${order.number}` },
    { text: summary(order) },
    { text: "Para concluir, pague com o Pix copia e cola. Ele vale por uma hora, e as velas ficam reservadas enquanto isso." },
    { code: order.pix?.code ?? "" },
    { link: "Ver o pedido", url: link },
    { text: help },
  ]);

export const paidEmail = (order: Order, link: string) =>
  write(order, `Pagamento confirmado, pedido ${order.number}`, [
    { title: "Pagamento confirmado" },
    { text: summary(order) },
    { text: delivery(order) },
    { link: "Acompanhar o pedido", url: link },
    { text: help },
  ]);

export const teamEmail = (order: Order, whatsapp: string, stockShort: boolean) =>
  write(order, `Novo pedido pago: ${order.number}`, [
    { title: `Pedido ${order.number} pago` },
    ...(stockShort ? [{ text: "Atenção: o pagamento chegou quando não havia mais unidade no estoque. Fale com o cliente." }] : []),
    { text: summary(order) },
    { text: `${order.name}\n${order.email}\n${whatsapp}` },
    { text: order.pickup ? "Retirada: combine o lugar e o horário pelo WhatsApp." : order.address.join("\n") },
  ]);
