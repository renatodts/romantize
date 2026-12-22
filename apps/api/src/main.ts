import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createAccounts } from "./account/auth.ts";
import { createApi } from "./app.ts";
import { createDatabase } from "./database.ts";
import { crmAt } from "./integration/ask.ts";
import { readIntegration } from "./integration/settings.ts";
import { startIntegration } from "./integration/work.ts";
import { migrate } from "./migrate.ts";
import { startJobs } from "./store/jobs.ts";
import { orderKinds } from "./store/opening.ts";
import { readStore } from "./store/store.ts";
import { createAuth, readPanelSettings } from "./staff/auth.ts";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // The page waits 8 seconds for a contact, so fail before that.
  connectionTimeoutMillis: 5000,
});
// A dropped idle connection must not stop the process.
pool.on("error", (error) => console.error("database connection lost", error.name));

if (process.env.DATABASE_URL) {
  const connection = await pool.connect();
  try {
    for (const name of await migrate(connection)) console.log(`migration applied: ${name}`);
  } finally {
    connection.release();
  }
}

const settings = readPanelSettings(process.env);
const staff = settings && { auth: createAuth(pool, settings), siteUrl: settings.siteUrl };
const database = createDatabase(pool);
const kinds = process.env.DATABASE_URL ? await orderKinds(database) : { test: false, real: false };
const store = readStore(process.env, database, kinds);
// An account is only of use where one can buy.
const accounts = settings && store && createAccounts(pool, settings, store);
const integration = store && readIntegration(process.env, store);
if (store && integration?.send) {
  const crm = crmAt(database, integration.send);
  if (integration.messages) store.crm = crm;
  if (integration.sales) store.crmSales = crm;
}
const api = createApi(database, { version: process.env.VERSION, staff, store, accounts, integration });
const stopJobs = store && startJobs(store);
const stopIntegration = store && integration && startIntegration(store, integration);

const port = Number(process.env.PORT ?? 3001);
const server = serve({ fetch: api.fetch, port }, () => {
  console.log(`api listening on ${port}`);
});

// Finish the requests in progress when the container is stopped.
process.once("SIGTERM", () => {
  stopJobs?.();
  stopIntegration?.();
  server.close(() => void pool.end());
});
