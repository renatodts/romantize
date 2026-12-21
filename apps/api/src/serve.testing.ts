import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { proxy } from "hono/proxy";
import { createApi } from "./app.ts";
import { createTestDatabase } from "./pglite.testing.ts";
import { createAuth } from "./staff/auth.ts";
import { inviteStaff } from "./staff/invites.ts";

// The API on a new in-memory database, for the browser tests. With SITE, it also stands in front of
// the site, as the server's proxy does, so the panel works at one address.
const { PORT, SITE } = process.env;
const { database, pool } = await createTestDatabase();
const siteUrl = `http://localhost:${PORT}`;
const auth = createAuth(pool as never, { siteUrl, secret: "k3Jd9".repeat(8) });
const api = createApi(database, { staff: { auth, siteUrl } });

const server = new Hono();
// What the staff command does, for a test to begin with.
server.post("/testing/invite/:email", async (c) => c.text(await inviteStaff(database, siteUrl, c.req.param("email"))));
server.all("/api/*", (c) => api.fetch(c.req.raw));
if (SITE) {
  server.all("*", (c) => {
    const { pathname, search } = new URL(c.req.url);
    return proxy(SITE + pathname + search, { ...c.req, headers: { ...c.req.header(), host: `localhost:${PORT}` } });
  });
}
serve({ fetch: server.fetch, port: Number(PORT) });
