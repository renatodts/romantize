import { defineConfig, devices } from "@playwright/test";

// Runs against the production build: `npm run build` first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://localhost:4173" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: "npm run start -w @romantize/web",
    env: { PORT: "4173" },
    url: "http://localhost:4173/natal-2026/belem/",
  },
});
