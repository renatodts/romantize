import { Pool } from "pg";
import { createDatabase } from "./database.ts";
import { checkStore } from "./store/check.ts";

// Run by hand, with the settings of the API: see docs/opening.md. It changes nothing.
const { DATABASE_URL } = process.env;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  const findings = await checkStore(process.env, createDatabase(pool));
  for (const { state, text } of findings) console.log(`${state.padEnd(11)} ${text}`);
  const left = findings.filter(({ state }) => state === "missing").length;
  console.log(left > 0 ? `\nnot ready: ${left} missing` : "\nnothing missing among what could be checked");
  if (left > 0) process.exitCode = 1;
} catch (error) {
  console.error("not checked:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
} finally {
  await pool.end();
}
