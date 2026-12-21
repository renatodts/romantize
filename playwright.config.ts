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
  ],
});
