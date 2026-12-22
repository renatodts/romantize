import { formatDay } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import { compose } from "./emails.ts";
import { queueEmail } from "./outbox.ts";
import type { Store } from "./store.ts";

const notice = 7 * 24 * 60 * 60_000;

/** Tells the team, once for each token, that the access to Melhor Envio is about to end. Without it there is no shipping to sell. */
export async function warnOfAccess({ database, labelsUntil, test }: Store) {
  if (!labelsUntil || labelsUntil.getTime() - Date.now() > notice) return;
  const { company } = await readSettings(database);
  if (!company.email) return;
  const day = labelsUntil.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const email = compose(`O acesso ao Melhor Envio termina em ${formatDay(day)}`, [
    { title: "Renove o acesso ao Melhor Envio" },
    {
      text: `O token do Melhor Envio que a loja usa termina em ${formatDay(day)}. Depois disso o site não calcula mais o frete, ninguém consegue comprar com entrega e o painel não faz etiquetas.`,
    },
    { text: "Crie um token novo no Melhor Envio, troque o valor de MELHOR_ENVIO_TOKEN na API e reinicie a API." },
  ]);
  await queueEmail(database, `access-melhor-envio-${day}`, company.email, test, email);
}
