import { createServer, request } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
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

const app = new Hono();
// What the staff command does, for a test to begin with.
app.post("/testing/invite/:email", async (c) => c.text(await inviteStaff(database, siteUrl, c.req.param("email"))));
app.all("/api/*", (c) => api.fetch(c.req.raw));

const handle = getRequestListener(app.fetch);
createServer((incoming, outgoing) => {
  if (!SITE || /^\/(api|testing)\//.test(incoming.url ?? "")) return void handle(incoming, outgoing);
  // Passes everything on as it came, the Host header included.
  const { method, headers } = incoming;
  const passed = request(SITE + incoming.url, { method, headers }, (answer) => {
    outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(outgoing);
  });
  passed.on("error", () => outgoing.writeHead(502).end());
  incoming.pipe(passed);
}).listen(Number(PORT));
