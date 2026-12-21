import { serve } from "@hono/node-server";
import { createApi } from "./app.ts";
import { createTestDatabase } from "./pglite.testing.ts";

// The API on a new in-memory database, for the browser tests.
const { database } = await createTestDatabase();
serve({ fetch: createApi(database).fetch, port: Number(process.env.PORT) });
