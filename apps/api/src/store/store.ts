import type { Cards } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import type { Database } from "../database.ts";
import { type FindAddress, viaCep } from "./addresses.ts";
import { type Labels, melhorEnvioLabels, simulatedLabels } from "./carrier-labels.ts";
import { melhorEnvio, type QuoteShipping, simulatedCarriers } from "./carriers.ts";
import { type Gateway, isTestAccount, mercadoPagoTest, simulatedGateway } from "./gateways.ts";
import { type Mailer, resend } from "./outbox.ts";

/** What the store works with. Tests put their own services here. */
export interface Services {
  findAddress: FindAddress;
  quoteShipping: QuoteShipping;
  /** Who sells the labels now. */
  labels: Labels;
  /** Still answers for the labels of when there was no credential. */
  simulatedLabels: Labels;
  /** The gateway to use now. It may still be finding out whether its credential is safe. */
  gateway: () => Promise<Gateway>;
  /** Made and still answers for the payments of when there was no credential. */
  simulation: Gateway;
  /** How the browser asks for a card. Null offers none, and a null key is the simulated form. */
  cards: Cards | null;
  /** Null records each email without sending it. */
  sendEmail: Mailer | null;
  /** Checks the notices of Mercado Pago. Without it none is accepted, and the payments are asked for. */
  webhookSecret: string | null;
  /** Checks the notices of Melhor Envio. Without it none is accepted, and the labels are asked for. */
  labelSecret: string | null;
}

export interface Store extends Services {
  database: Database;
  siteUrl: string;
  /** In the test store nothing is charged, the stock stays as it is, and only the team gets emails. */
  test: boolean;
}

/** Reads what turns the store on. There is no value for a store that charges: that is a later stage. */
export function readStore(env: NodeJS.ProcessEnv, database: Database): Store | null {
  if (env.STORE_MODE !== "test") {
    if (env.STORE_MODE) console.warn("the store is off: STORE_MODE only knows the value test");
    return null;
  }
  if (!env.SITE_URL || !URL.canParse(env.SITE_URL)) {
    console.warn("the store is off: SITE_URL is not an address");
    return null;
  }
  const { MERCADO_PAGO_TOKEN, MERCADO_PAGO_PUBLIC_KEY, MERCADO_PAGO_WEBHOOK_SECRET, MELHOR_ENVIO_TOKEN, RESEND_KEY, EMAIL_FROM } = env;
  const { MELHOR_ENVIO_WEBHOOK_SECRET } = env;
  const missing = Object.entries({ MERCADO_PAGO_TOKEN, MELHOR_ENVIO_TOKEN, RESEND_KEY }).filter(([, key]) => !key);
  console.log(`the store is on, in test. Simulated: ${missing.map(([name]) => name).join(", ") || "nothing"}`);
  const simulation = simulatedGateway(database);
  const freeLabels = simulatedLabels(database);
  const contact = async () => (await readSettings(database)).company.email;
  return {
    database,
    siteUrl: new URL(env.SITE_URL).origin,
    test: true,
    findAddress: viaCep(),
    quoteShipping: MELHOR_ENVIO_TOKEN ? melhorEnvio(MELHOR_ENVIO_TOKEN) : simulatedCarriers,
    labels: MELHOR_ENVIO_TOKEN ? melhorEnvioLabels(MELHOR_ENVIO_TOKEN, contact) : freeLabels,
    simulatedLabels: freeLabels,
    simulation,
    cards: cardsOf(MERCADO_PAGO_TOKEN, MERCADO_PAGO_PUBLIC_KEY),
    gateway: MERCADO_PAGO_TOKEN ? onlyTestAccount(MERCADO_PAGO_TOKEN, simulation) : async () => simulation,
    sendEmail: RESEND_KEY ? resend(RESEND_KEY, EMAIL_FROM || "Romantize <onboarding@resend.dev>") : null,
    webhookSecret: MERCADO_PAGO_WEBHOOK_SECRET || null,
    labelSecret: MELHOR_ENVIO_WEBHOOK_SECRET || null,
  };
}

/** The form and the credential must be of the same account, so one of them alone offers no card. */
function cardsOf(token?: string, publicKey?: string): Cards | null {
  if (!token) return { publicKey: null };
  if (publicKey) return { publicKey };
  console.warn("no card is offered: MERCADO_PAGO_PUBLIC_KEY is missing");
  return null;
}

/**
 * Mercado Pago when its account says that it is a test one, and the simulation when it says that it is
 * not. An account that cannot be read is a gateway that does not answer: no payment is made or ended.
 */
export function onlyTestAccount(token: string, simulation: Gateway, base?: string) {
  let answer: Promise<Gateway> | undefined;
  return () => {
    answer ??= isTestAccount(token, base).then(
      (test) => {
        if (test) return mercadoPagoTest(token, base);
        console.error("MERCADO_PAGO_TOKEN is not of a test account, so it is not used and payments are simulated");
        return simulation;
      },
      (error: Error) => {
        console.error("no payment works for now, because the account of MERCADO_PAGO_TOKEN could not be read");
        answer = undefined;
        throw error;
      },
    );
    return answer;
  };
}
