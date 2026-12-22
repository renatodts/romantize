import { createServer, request } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { createAccounts } from "./account/auth.ts";
import { createApi } from "./app.ts";
import { crmAt } from "./integration/ask.ts";
import { sendSecret, simulatedCrm, simulatedSales } from "./integration/crm.testing.ts";
import { secretKey } from "./integration/signature.ts";
import { createTestDatabase } from "./pglite.testing.ts";
import { createAuth } from "./staff/auth.ts";
import { inviteStaff } from "./staff/invites.ts";
import { simulatedLabels } from "./store/carrier-labels.ts";
import { simulatedCarriers } from "./store/carriers.ts";
import { simulatedGateway } from "./store/gateways.ts";
import { askAgain } from "./store/crm-messages.ts";
import { askSalesAgain } from "./store/sale-requests.ts";
import type { Store } from "./store/store.ts";
import { crmReadKey, crmSecret, fillStore } from "./store/store.testing.ts";

// The API on a new in-memory database, for the browser tests. With SITE, it also stands in front of
// the site, as the server's proxy does, so the panel works at one address. With STORE, it sells, with
// the same simulations that the test address uses before it has the services' accounts. With CARD_KEY, the
// order page opens Mercado Pago's form instead of the simulated one. With CRM, messages leave by a simulated one.
const { PORT, SITE, STORE, CARD_KEY, CRM } = process.env;
const { database, pool } = await createTestDatabase();
const siteUrl = `http://localhost:${PORT}`;
const settings = { siteUrl, secret: "k3Jd9".repeat(8) };
const auth = createAuth(pool as never, settings);
const simulation = simulatedGateway(database);
const freeLabels = simulatedLabels(database);
const store: Store = {
  database,
  siteUrl,
  test: true,
  sells: true,
  labelsUntil: null,
  findAddress: async (cep) =>
    cep === "01310100" ? { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" } : null,
  quoteShipping: simulatedCarriers,
  labels: freeLabels,
  simulatedLabels: freeLabels,
  gateway: async () => simulation,
  simulation,
  cards: { publicKey: CARD_KEY ?? null },
  sendEmail: null,
  webhookSecret: null,
  labelSecret: null,
  crm: null,
  crmSales: null,
};
const crm = CRM ? await simulatedCrm() : null;
if (crm) store.crm = store.crmSales = crmAt(database, { url: crm.url, key: secretKey(sendSecret) as Buffer });
if (STORE) await fillStore(database, 50);
const api = createApi(database, {
  staff: { auth, siteUrl },
  store: STORE ? store : null,
  accounts: STORE ? createAccounts(pool as never, settings, store) : null,
  integration: STORE ? { receiveKey: secretKey(crmSecret), readKey: crmReadKey, send: null, feed: null, messages: false, sales: false } : null,
});

const app = new Hono();
// What the staff command does, for a test to begin with.
app.post("/testing/invite/:email", async (c) => c.text(await inviteStaff(database, siteUrl, c.req.param("email"))));
// The link of the last email to someone, which the mailbox would have.
app.get("/testing/link/:email", async (c) => {
  const { rows } = await database.query<{ text: string }>(
    "SELECT text FROM outbox_emails WHERE recipient = $1 AND key LIKE 'account-%' ORDER BY created_at DESC LIMIT 1",
    [c.req.param("email")],
  );
  return c.text(/https?:\S+#\S+/.exec(rows[0]?.text ?? "")?.[0] ?? "");
});
app.post("/testing/stock/:slug/:units", async (c) => {
  await database.query("UPDATE product_sizes SET stock = $2 FROM products WHERE products.id = product_id AND slug = $1", [
    c.req.param("slug"),
    Number(c.req.param("units")),
  ]);
  return c.body(null, 204);
});
app.post("/testing/untracked/:slug", async (c) => {
  await database.query("UPDATE products SET tracks_stock = false WHERE slug = $1", [c.req.param("slug")]);
  return c.body(null, 204);
});
const sales = simulatedSales();
/** It makes and changes sales as the contract says, and sends each message. `changes` go over what it says of a sale. */
app.post("/testing/crm/sells", async (c) => {
  const changes: object = await c.req.json();
  if (crm) crm.answer = (message) => (message.type.startsWith("sale.") ? sales.does(message, changes) : { body: { status: "sent" } });
  return c.body(null, 204);
});
// What the simulated CRM answers from now on.
app.post("/testing/crm/answer", async (c) => {
  if (crm) crm.answer = await c.req.json();
  return c.body(null, 204);
});
app.get("/testing/crm/received", (c) => c.json(crm?.received ?? []));
/** Gives a conversation to every contact, as it is after the first message. */
app.post("/testing/crm/conversations", async (c) => {
  await database.query("UPDATE contacts SET conversation_url = 'https://' || $1::text || '/conversas/' || external_id", [store.crm?.host ?? ""]);
  return c.body(null, 204);
});
/** Lets some minutes go by for what was asked of the CRM, and does what the job does then. */
app.post("/testing/crm/later/:minutes", async (c) => {
  for (const table of ["purchase_messages", "sale_requests"]) {
    await database.query(
      `UPDATE ${table} SET created_at = created_at - $1 * interval '1 minute', next_at = next_at - $1 * interval '1 minute'`,
      [Number(c.req.param("minutes"))],
    );
  }
  await askAgain(store, Date.now() + 10_000);
  await askSalesAgain(store, Date.now() + 10_000);
  return c.body(null, 204);
});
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
