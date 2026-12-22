import type { Queries } from "../database.ts";

/** Which kinds of orders a database has. Test sales and contacts of superbaileys count too. A store acts for one of them only. */
export interface OrderKinds {
  test: boolean;
  real: boolean;
}

export async function orderKinds(queries: Queries): Promise<OrderKinds> {
  const { rows } = await queries.query<OrderKinds>(
    `SELECT EXISTS (SELECT 1 FROM orders WHERE test UNION ALL SELECT 1 FROM won_sales WHERE test
       UNION ALL SELECT 1 FROM contacts WHERE test
       UNION ALL SELECT 1 FROM sale_requests WHERE test) AS test, EXISTS (SELECT 1 FROM orders WHERE NOT test) AS real`,
  );
  return rows[0] ?? { test: false, real: false };
}

/** The only address where the store charges. */
export const home = "https://romantize.com";

const needed = [
  "MERCADO_PAGO_TOKEN",
  "MERCADO_PAGO_PUBLIC_KEY",
  "MERCADO_PAGO_WEBHOOK_SECRET",
  "MELHOR_ENVIO_TOKEN",
  "RESEND_KEY",
  "EMAIL_FROM",
] as const;

export const isHome = ({ SITE_URL }: NodeJS.ProcessEnv) =>
  SITE_URL !== undefined && URL.canParse(SITE_URL) && new URL(SITE_URL).origin === home;

/** Of a token or a public key. The newer test ones begin like the real ones, and cannot be told. */
export const isTestCredential = (value: string) => value.startsWith("TEST-");

/** What a store that charges still needs in its settings, by name and never by value. */
export function liveGaps(env: NodeJS.ProcessEnv): string[] {
  const gaps: string[] = needed.filter((name) => !env[name]);
  if (!isHome(env)) gaps.unshift(`SITE_URL (must be ${home})`);
  if ((env.AUTH_SECRET ?? "").length < 32) gaps.push("AUTH_SECRET (32 characters or more, for the panel)");
  for (const name of ["MERCADO_PAGO_TOKEN", "MERCADO_PAGO_PUBLIC_KEY"] as const) {
    if (isTestCredential(env[name] ?? "")) gaps.push(`${name} (this one is of a test)`);
  }
  if (/@(.+\.)?resend\.dev\b/i.test(env.EMAIL_FROM ?? "")) gaps.push("EMAIL_FROM (resend.dev only sends to its owner)");
  return gaps;
}

/** The end that a token says it has, or null when it does not say. */
export function tokenEnd(token: string): Date | null {
  try {
    const { exp } = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { exp?: unknown };
    return typeof exp === "number" && exp > 0 ? new Date(exp * 1000) : null;
  } catch {
    return null;
  }
}
