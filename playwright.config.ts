import { defineConfig, devices } from "@playwright/test";

// Runs against the production build: `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://localhost:4173" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: ([
    { port: 4173, env: {} },
    // The same build as the test address runs it: e2e/test-address.spec.ts.
    { port: 4174, env: { SITE_ENV: "test" } },
  ] as { port: number; env: Record<string, string> }[]).map(({ port, env }) => ({
    command: "npm run start -w @romantize/web",
    env: { ...env, PORT: String(port) },
    url: `http://localhost:${port}/natal-2026/belem/`,
  })),
});
