import type { Cards } from "@romantize/core";
import { readSettings } from "../admin/settings.ts";
import type { Database } from "../database.ts";
import { type FindAddress, viaCep } from "./addresses.ts";
import { type Labels, melhorEnvioLabels, simulatedLabels } from "./carrier-labels.ts";
import { melhorEnvio, production, type QuoteShipping, sandbox, simulatedCarriers } from "./carriers.ts";
import { accountOf, type Gateway, mercadoPago, simulatedGateway } from "./gateways.ts";
import { home, isHome, isTestCredential, liveGaps, type OrderKinds, tokenEnd } from "./opening.ts";
import { type Mailer, resend } from "./outbox.ts";
import { ServiceError } from "./outside.ts";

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

/** What the CRM answered. `status` is 0 when it did not, or when its answer was cut. */
export interface CrmAnswer {
  status: number;
  body: Record<string, unknown> | null;
}

export interface CrmRequest {
  type: string;
  id: string;
  at: Date;
  data: object;
  /** What is wrong with a 200, to be listed: a code, or a few words. Empty when nothing is. */
  wrong: (body: CrmAnswer["body"]) => string;
}

/** Asks the CRM for something. */
export interface Crm {
  /**
   * Never throws. The CRM may read the store before it answers, so never call it inside a transaction. The same `id`
   * and `at` make it the same request, however many times it is asked.
   */
  ask(request: CrmRequest): Promise<CrmAnswer>;
  /** Where its pages are, such as `crm.example.com`. */
  host: string;
}

export interface Store extends Services {
  database: Database;
  siteUrl: string;
  /** In the test store nothing is charged, the stock stays as it is, and only the team gets emails. */
  test: boolean;
  /** False when it only serves the orders it already has. */
  sells: boolean;
  /** When the access to Melhor Envio ends, if its token says. */
  labelsUntil: Date | null;
  /** Sends the messages of the team by WhatsApp. Null leaves them to the WhatsApp of each person. */
  crm: Crm | null;
  /** Makes and changes the sales that the team types. Null leaves them to be made in the CRM. */
  crmSales: Crm | null;
}

/**
 * Reads what turns the store on. `kinds` is what the database has: customers who paid must find their orders
 * whatever the settings say, so a real order always brings up the real store, and a wrong setting only stops
 * new purchases.
 */
export function readStore(env: NodeJS.ProcessEnv, database: Database, kinds: OrderKinds): Store | null {
  const mode = env.STORE_MODE;
  if (mode && mode !== "test" && mode !== "live") console.warn("STORE_MODE only knows the values test and live");
  if (mode !== "live" && !kinds.real && mode !== "test") return null;
  if (mode === "live" || kinds.real) return liveStore(env, database, kinds);
  if (!env.SITE_URL || !URL.canParse(env.SITE_URL)) {
    console.warn("the store is off: SITE_URL is not an address");
    return null;
  }
  return testStore(env, database, new URL(env.SITE_URL).origin);
}

function common(env: NodeJS.ProcessEnv, database: Database, siteUrl: string) {
  return {
    database,
    siteUrl,
    findAddress: viaCep(),
    simulation: simulatedGateway(database),
    simulatedLabels: simulatedLabels(database),
    webhookSecret: env.MERCADO_PAGO_WEBHOOK_SECRET || null,
    labelSecret: env.MELHOR_ENVIO_WEBHOOK_SECRET || null,
    // Its settings are read after the store: `main.ts`.
    crm: null,
    crmSales: null,
  };
}

const contactOf = (database: Database) => async () => (await readSettings(database)).company.email;

function testStore(env: NodeJS.ProcessEnv, database: Database, siteUrl: string): Store {
  const { MERCADO_PAGO_TOKEN, MERCADO_PAGO_PUBLIC_KEY, MELHOR_ENVIO_TOKEN, RESEND_KEY, EMAIL_FROM } = env;
  const missing = Object.entries({ MERCADO_PAGO_TOKEN, MELHOR_ENVIO_TOKEN, RESEND_KEY }).filter(([, key]) => !key);
  console.log(`the store is on, in test. Simulated: ${missing.map(([name]) => name).join(", ") || "nothing"}`);
  const parts = common(env, database, siteUrl);
  const { simulation } = parts;
  return {
    ...parts,
    test: true,
    sells: true,
    quoteShipping: MELHOR_ENVIO_TOKEN ? melhorEnvio(MELHOR_ENVIO_TOKEN, sandbox) : simulatedCarriers,
    labels: MELHOR_ENVIO_TOKEN ? melhorEnvioLabels(MELHOR_ENVIO_TOKEN, contactOf(database), sandbox) : parts.simulatedLabels,
    labelsUntil: tokenEnd(MELHOR_ENVIO_TOKEN ?? ""),
    cards: cardsOf(MERCADO_PAGO_TOKEN, MERCADO_PAGO_PUBLIC_KEY),
    gateway: MERCADO_PAGO_TOKEN ? onlyTestAccount(MERCADO_PAGO_TOKEN, simulation) : async () => simulation,
    sendEmail: RESEND_KEY ? resend(RESEND_KEY, EMAIL_FROM || "Romantize <onboarding@resend.dev>") : null,
  };
}

/** The store that charges. It never simulates: what has no credential fails, and is tried again later. */
function liveStore(env: NodeJS.ProcessEnv, database: Database, kinds: OrderKinds): Store {
  const gaps = liveGaps(env);
  if (env.STORE_MODE !== "live") gaps.push("STORE_MODE=live");
  if (kinds.test) gaps.push("a database without test orders (forget-test-orders.main.ts erases them)");
  if (gaps.length > 0) console.error(`the store sells nothing new, and serves the orders it has. Missing: ${gaps.join(", ")}`);
  else console.log("the store is on, and charges for real");
  // A copy of the store at another address must not act on real orders.
  const { MERCADO_PAGO_TOKEN = "", MERCADO_PAGO_PUBLIC_KEY = "", MELHOR_ENVIO_TOKEN, RESEND_KEY, EMAIL_FROM }: NodeJS.ProcessEnv =
    isHome(env) ? env : {};
  // Whoever paid still opens the order, even when the address in the settings is wrong.
  const siteUrl = env.SITE_URL && URL.canParse(env.SITE_URL) ? new URL(env.SITE_URL).origin : home;
  const [token, publicKey] = [MERCADO_PAGO_TOKEN, MERCADO_PAGO_PUBLIC_KEY].map((value) => (isTestCredential(value) ? "" : value));
  return {
    ...common(env, database, siteUrl),
    test: false,
    sells: gaps.length === 0,
    quoteShipping: MELHOR_ENVIO_TOKEN ? melhorEnvio(MELHOR_ENVIO_TOKEN, production) : async () => noCredential("Melhor Envio"),
    labels: MELHOR_ENVIO_TOKEN ? melhorEnvioLabels(MELHOR_ENVIO_TOKEN, contactOf(database), production) : noLabels,
    labelsUntil: tokenEnd(MELHOR_ENVIO_TOKEN ?? ""),
    cards: token && publicKey ? { publicKey } : null,
    gateway: token ? onlyRealAccount(token) : async () => noCredential("Mercado Pago"),
    sendEmail: RESEND_KEY && EMAIL_FROM ? resend(RESEND_KEY, EMAIL_FROM) : null,
  };
}

function noCredential(service: string): never {
  throw new ServiceError(service, 0, "no_credential");
}

const refuseLabel = async () => noCredential("Melhor Envio");

const noLabels: Labels = {
  name: "melhor-envio",
  quote: refuseLabel,
  add: refuseLabel,
  remove: refuseLabel,
  pay: refuseLabel,
  generate: refuseLabel,
  read: refuseLabel,
  file: refuseLabel,
  cancel: refuseLabel,
};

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
export const onlyTestAccount = (token: string, simulation: Gateway, base?: string) =>
  byAccount(token, base, (test) => {
    if (test) return mercadoPago(token, { test, base });
    console.error("MERCADO_PAGO_TOKEN is not of a test account, so it is not used and payments are simulated");
    return simulation;
  });

/** Mercado Pago when its account is not a test one. With any other answer, no payment is made or ended. */
export const onlyRealAccount = (token: string, base?: string) =>
  byAccount(token, base, (test, known) => {
    if (test || !known) throw new ServiceError("Mercado Pago", 0, test ? "test_account" : "unknown_account");
    return mercadoPago(token, { test, base });
  });

/** Asks once whose the credential is. An answer that did not come is asked for again at the next payment. */
function byAccount(token: string, base: string | undefined, choose: (test: boolean, known: boolean) => Gateway) {
  let answer: Promise<Gateway> | undefined;
  return () => {
    answer ??= accountOf(token, base)
      .then(({ test, known }) => choose(test, known))
      .catch((error: Error) => {
        console.error(`no payment works for now, because of the account of MERCADO_PAGO_TOKEN: ${error.message}`);
        answer = undefined;
        throw error;
      });
    return answer;
  };
}
