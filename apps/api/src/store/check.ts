import type { Missing } from "@romantize/core";
import { readOverview } from "../admin/overview.ts";
import { readSettings } from "../admin/settings.ts";
import { readCatalog } from "../catalog.ts";
import type { Database } from "../database.ts";
import { production } from "./carriers.ts";
import { accountOf } from "./gateways.ts";
import { home, liveGaps, tokenEnd } from "./opening.ts";
import { callService, record, ServiceError } from "./outside.ts";
import { countTestOrders } from "./test-orders.ts";

export interface Finding {
  state: "ready" | "missing" | "not checked" | "note";
  text: string;
}

const ready = (text: string): Finding => ({ state: "ready", text });
const missing = (text: string): Finding => ({ state: "missing", text });
const unchecked = (text: string): Finding => ({ state: "not checked", text });
const note = (text: string): Finding => ({ state: "note", text });

const reason = (error: unknown) => (error instanceof Error ? error.message : "unknown error");
/** The service understood who is asking, and said no. */
const isDenied = (error: unknown) => error instanceof ServiceError && [400, 401, 403].includes(error.status);

/** All that the store that charges needs before it opens. It only reads, and never tells a secret. */
export async function checkStore(env: NodeJS.ProcessEnv, database: Database): Promise<Finding[]> {
  const gaps = liveGaps(env);
  const settings = gaps.length > 0 ? gaps.map((gap) => missing(`setting ${gap}`)) : [ready("every setting is filled in")];
  const parts = await Promise.all([
    mercadoPagoAccount(env.MERCADO_PAGO_TOKEN),
    melhorEnvioAccess(env.MELHOR_ENVIO_TOKEN, database),
    emailDomain(env.RESEND_KEY, env.EMAIL_FROM),
    panel(database),
    publicSite(),
  ]);
  const mode =
    env.STORE_MODE === "live"
      ? note("STORE_MODE is live: the store sells once nothing is missing")
      : note("STORE_MODE is not live, so the store does not charge. Setting it is the last step");
  return [...settings, ...parts.flat(), mode];
}

async function mercadoPagoAccount(token?: string): Promise<Finding[]> {
  if (!token) return [];
  try {
    const { known, test, name } = await accountOf(token);
    if (test) return [missing(`Mercado Pago: the token is of a test account, ${name}`)];
    if (!known) return [unchecked("Mercado Pago did not say whose the token is, and the store refuses it while it does not")];
    return [
      ready(`Mercado Pago: the money goes to the account ${name}`),
      note("Mercado Pago: confirm there that both keys come from \"Credenciais de produção\". Nothing here can tell"),
    ];
  } catch (error) {
    return [isDenied(error) ? missing(`Mercado Pago refuses the token: ${reason(error)}`) : unchecked(reason(error))];
  }
}

async function melhorEnvioAccess(token: string | undefined, database: Database): Promise<Finding[]> {
  if (!token) return [];
  const { company } = await readSettings(database);
  const end = tokenEnd(token);
  const until = end ? `until ${end.toISOString().slice(0, 10)}` : "its token does not say until when";
  try {
    await callService("Melhor Envio", `${production}/api/v2/me`, {
      headers: { authorization: `Bearer ${token}`, "user-agent": `Romantize (${company.email})` },
    });
    return [ready(`Melhor Envio gives access, ${until}`), note("Melhor Envio: a label is paid with the balance there")];
  } catch (error) {
    return [isDenied(error) ? missing(`Melhor Envio refuses the token: ${reason(error)}`) : unchecked(reason(error))];
  }
}

async function emailDomain(key: string | undefined, from = ""): Promise<Finding[]> {
  const domain = /@([\w.-]+)/.exec(from)?.[1]?.toLowerCase();
  if (!key || !domain) return [];
  try {
    const { data } = record(await callService("Resend", "https://api.resend.com/domains", { headers: { authorization: `Bearer ${key}` } }));
    const found = (Array.isArray(data) ? data : []).map(record).find(({ name }) => name === domain);
    if (found?.status === "verified") return [ready(`Resend: ${domain} is verified`)];
    return [missing(`Resend: ${domain} is ${found ? "not verified yet" : "not one of the domains of this account"}`)];
  } catch (error) {
    // A key that only sends is right for the store, and cannot read the domains.
    if (error instanceof ServiceError && error.code === "restricted_api_key") {
      return [unchecked(`Resend: the key only sends. See there whether ${domain} is verified`)];
    }
    return [isDenied(error) ? missing(`Resend refuses the key: ${reason(error)}`) : unchecked(reason(error))];
  }
}

/** Without the company or the shipping nothing sells. A candle that lacks something only stays out. */
const gapOf = (gap: Missing) =>
  "field" in gap
    ? missing(`panel, ${gap.area}: ${gap.field}`)
    : note(`panel, ${gap.product} ${gap.size}: ${gap.gaps.join(", ")}. This size is not for sale`);

async function panel(database: Database): Promise<Finding[]> {
  const { missing: gaps } = await readOverview(database);
  const findings = gaps.map(gapOf);
  const { products } = await readCatalog(database, { test: false, sells: true, cards: null });
  const sizes = products.flatMap((product) => product.sizes).filter(({ sale }) => sale === "open").length;
  findings.push(sizes > 0 ? ready(`sizes for sale: ${sizes}`) : missing("no size for sale"));

  const { rows } = await database.query<{ count: number }>(`SELECT count(*)::integer AS count FROM "user" WHERE role = 'staff'`);
  const people = rows[0]?.count ?? 0;
  findings.push(people > 0 ? ready(`people in the team: ${people}`) : missing("nobody in the team: staff.main.ts invites"));

  const { orders, sales, contacts } = await countTestOrders(database);
  findings.push(
    orders + sales + contacts === 0
      ? ready("no test order, sale or contact")
      : missing(`to erase: ${orders} test orders, ${sales} sales and ${contacts} contacts (forget-test-orders.main.ts)`),
  );
  return findings;
}

/** `SITE_ENV=test` on the real site would hide it from search engines, and is easy to copy from the test one. */
async function publicSite(): Promise<Finding[]> {
  try {
    const response = await fetch(`${home}/`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [unchecked(`${home} answered ${response.status}`)];
    return /noindex/i.test(response.headers.get("x-robots-tag") ?? "")
      ? [missing(`${home} hides from search engines: take SITE_ENV out of the site`)]
      : [ready(`${home} shows to search engines`)];
  } catch {
    return [unchecked(`${home} did not answer`)];
  }
}
