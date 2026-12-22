import { type AgreedItem, formatPrice, formatWhatsapp } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import type { Queries } from "../database.ts";
import { compose } from "./emails.ts";
import { queueEmail } from "./outbox.ts";
import type { Store } from "./store.ts";

const words = {
  refund_due: {
    title: "Uma venda já paga foi perdida",
    text: "O dinheiro desta venda foi recebido fora da loja, e ela foi dada como perdida no CRM. Devolva o valor ao cliente e marque no painel.",
  },
  changed_after_order: {
    title: "Uma venda mudou depois de paga",
    text: "A venda mudou no CRM, mas o pedido já estava pago e ficou como estava. Confira se é preciso cancelar o pedido, devolver algum valor ou combinar algo com o cliente.",
  },
};

interface About {
  id: string;
  version: number;
  name: string;
  whatsapp: string;
  items: AgreedItem[];
  /** The order that paid it, which is what opens. */
  order_id: string | null;
}

/** Tells the team, once, that a sale needs a person. Call it in the transaction of what it tells. */
export async function warnOfSale(store: Store, queries: Queries, sale: About, what: keyof typeof words) {
  const { company } = await readSettings(queries);
  if (!company.email) return;
  const { title, text } = words[what];
  const { rows } = await queries.query<{ number: number }>("SELECT number FROM orders WHERE id = $1", [sale.order_id]);
  const page = rows[0] ? rows[0].number : `venda/${sale.id}`;
  const email = compose(`${store.test ? "[Teste] " : ""}${title}`, [
    { title },
    { text },
    {
      text: sale.items
        .map(({ name, size, quantity, priceCents }) => `${quantity} × ${name}, ${size}: ${formatPrice(priceCents * quantity)}`)
        .join("\n"),
    },
    { text: [sale.name, sale.whatsapp && formatWhatsapp(sale.whatsapp)].filter(Boolean).join("\n") || "Cliente sem nome" },
    { link: "Abrir no painel", url: `${store.siteUrl}/admin/pedidos/${page}` },
  ]);
  await queueEmail(queries, `sale-${what}-team:${sale.id}:${sale.version}`, company.email, store.test, email);
}
