import { defineConfig, devices } from "@playwright/test";

const api = (port: number, env: Record<string, string> = {}) => ({
  command: "node apps/api/src/serve.testing.ts",
  env: { ...env, PORT: String(port) },
  url: `http://localhost:${port}/api/health`,
});

const site = (port: number, env: Record<string, string>) => ({
  command: "npm run start -w @romantize/web",
  env: { ...env, PORT: String(port) },
  url: `http://localhost:${port}/natal-2026/belem/`,
});

// Runs against the production build: `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://localhost:4173" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    api(4175),
    site(4173, { API_URL: "http://localhost:4175" }),
    // The same build as the test address runs it: e2e/test-address.spec.ts.
    site(4174, { API_URL: "http://localhost:4175", SITE_ENV: "test" }),
    // A site that never reached its API: e2e/api-down.spec.ts.
    site(4176, { API_URL: "http://localhost:9" }),
    // The panel's own site and database, at one address: e2e/panel.spec.ts.
    api(4177, { SITE: "http://localhost:4178" }),
    site(4178, { API_URL: "http://localhost:4177", SITE_URL: "http://localhost:4177" }),
    // The store selling, with its own site and database, at one address: e2e/store.spec.ts.
    api(4179, { SITE: "http://localhost:4180", STORE: "1" }),
    site(4180, { API_URL: "http://localhost:4179", SITE_URL: "http://localhost:4179", SITE_ENV: "test" }),
    // The same, where the CRM sends the messages: e2e/crm-messages.spec.ts.
    api(4181, { SITE: "http://localhost:4182", STORE: "1", CRM: "1" }),
    site(4182, { API_URL: "http://localhost:4181", SITE_URL: "http://localhost:4181", SITE_ENV: "test" }),
    // The same, where the CRM makes and changes the sales: e2e/new-sale.spec.ts.
    api(4183, { SITE: "http://localhost:4184", STORE: "1", CRM: "1" }),
    site(4184, { API_URL: "http://localhost:4183", SITE_URL: "http://localhost:4183", SITE_ENV: "test" }),
  ],
});
