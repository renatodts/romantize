import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createApi } from "./app.ts";
import { createDatabase } from "./database.ts";
import { migrate } from "./migrate.ts";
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
const api = createApi(createDatabase(pool), { version: process.env.VERSION, staff });

const port = Number(process.env.PORT ?? 3001);
const server = serve({ fetch: api.fetch, port }, () => {
  console.log(`api listening on ${port}`);
});

// Finish the requests in progress when the container is stopped.
process.once("SIGTERM", () => server.close(() => void pool.end()));
