import { serve } from "@hono/node-server";
import type { ServerBuild } from "react-router";
import { createSite } from "./app.ts";

// Without it the home would open with no candles, so stop: the version already running stays.
if (!process.env.API_URL) {
  console.error("API_URL is required: the address of the API, such as http://localhost:3001");
  process.exit(1);
}

const buildUrl = new URL("../build/server/index.js", import.meta.url);
const build = (await import(buildUrl.href)) as ServerBuild;
const clientDir = new URL("../build/client/", import.meta.url).pathname;
const port = Number(process.env.PORT ?? 3000);

const server = serve({ fetch: createSite(build, clientDir, process.env).fetch, port }, () => {
  console.log(`site listening on ${port}`);
});

// Finish the requests in progress when the container is stopped.
process.once("SIGTERM", () => server.close());
