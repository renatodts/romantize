import { Pool } from "pg";
import { createDatabase } from "./database.ts";
import { countTestOrders, eraseTestOrders } from "./store/test-orders.ts";

// Run by hand, once, before the store opens: see docs/opening.md.
const { DATABASE_URL, STORE_MODE } = process.env;
const [option, ...others] = process.argv.slice(2);
if (!DATABASE_URL || others.length > 0 || (option && option !== "--erase")) {
  console.error("usage: DATABASE_URL=... node apps/api/src/forget-test-orders.main.ts [--erase]");
  process.exit(1);
}
if (STORE_MODE === "test") {
  console.error("nothing changed: this is the test store, and its orders are the ones that it needs");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  const database = createDatabase(pool);
  if (option === "--erase") {
    console.log(`test orders erased: ${await eraseTestOrders(database)}. Restart the API, so that it sees the change`);
  } else {
    const { orders, sales, contacts } = await countTestOrders(database);
    console.log(`test orders: ${orders}, sales of superbaileys: ${sales}, contacts: ${contacts}. Nothing changed. To erase them, run it again with --erase`);
  }
} catch (error) {
  // A database error can quote a customer in its detail, so print the message only.
  console.error("nothing changed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
} finally {
  await pool.end();
}
