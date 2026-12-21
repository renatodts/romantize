import { betterAuth } from "better-auth";
import { twoFactor } from "better-auth/plugins";
import type { Pool } from "pg";

export interface PanelSettings {
  /** The one address where the panel works, without a path. */
  siteUrl: string;
  secret: string;
}

/** Reads what the login needs. Null, with the reason in the log, turns only the panel off. */
export function readPanelSettings(env: NodeJS.ProcessEnv): PanelSettings | null {
  const off = (reason: string) => {
    console.warn(`the team panel is off: ${reason}`);
    return null;
  };
  if (!env.SITE_URL || !URL.canParse(env.SITE_URL)) return off("SITE_URL is not an address");
  const { protocol, hostname, origin } = new URL(env.SITE_URL);
  // Passwords and codes go through this address.
  if (protocol !== "https:" && !(protocol === "http:" && hostname === "localhost")) {
    return off("SITE_URL must start with https");
  }
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) {
    return off("AUTH_SECRET must have at least 32 characters");
  }
  return { siteUrl: origin, secret: env.AUTH_SECRET };
}

/** Creates the login. Sign-up is off: an account starts from an invitation (`invites.ts`). */
export function createAuth(pool: Pool, { siteUrl, secret }: PanelSettings, limitAttempts?: boolean) {
  return betterAuth({
    appName: "Romantize",
    baseURL: siteUrl,
    basePath: "/api/auth",
    secret,
    database: pool,
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
    // The proxy in front of the API writes this header itself. Without a value, only production limits.
    advanced: { ipAddress: { ipAddressHeaders: ["x-forwarded-for"] } },
    rateLimit: { enabled: limitAttempts },
    user: { additionalFields: { role: { type: "string", required: false, input: false } } },
    session: { additionalFields: { secondStep: { type: "boolean", required: false, input: false } } },
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => ({
            data: { ...session, secondStep: context?.path?.startsWith("/two-factor/verify-") ?? false },
          }),
        },
      },
    },
    plugins: [twoFactor()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
