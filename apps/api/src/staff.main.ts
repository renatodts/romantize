import { Pool } from "pg";
import { createDatabase } from "./database.ts";
import { readPanelSettings } from "./staff/auth.ts";
import { inviteStaff, removeStaff } from "./staff/invites.ts";

// Run by hand: see "The team panel" in docs/development.md.
const [action, email] = process.argv.slice(2);
if ((action !== "invite" && action !== "remove") || !email) {
  console.error("usage: node apps/api/src/staff.main.ts invite|remove <email>");
  process.exit(1);
}
const settings = readPanelSettings(process.env);
if (!settings || !process.env.DATABASE_URL) {
  console.error("DATABASE_URL, SITE_URL and AUTH_SECRET are required");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  const database = createDatabase(pool);
  if (action === "invite") {
    const link = await inviteStaff(database, settings.siteUrl, email);
    console.log(`Open this link once, within 48 hours. Whoever has it can enter as ${email}:\n${link}`);
  } else {
    const removed = await removeStaff(database, email);
    console.log(removed ? `${email} no longer enters the panel` : `${email} is not in the team`);
    if (!removed) process.exitCode = 1;
  }
} catch (error) {
  console.error("nothing changed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
} finally {
  await pool.end();
}
