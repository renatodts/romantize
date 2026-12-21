import { serve } from "@hono/node-server";
import type { ServerBuild } from "react-router";
import { createSite } from "./app.ts";

const buildUrl = new URL("../build/server/index.js", import.meta.url);
const build = (await import(buildUrl.href)) as ServerBuild;
const clientDir = new URL("../build/client/", import.meta.url).pathname;
const port = Number(process.env.PORT ?? 3000);

const server = serve({ fetch: createSite(build, clientDir, process.env).fetch, port }, () => {
  console.log(`site listening on ${port}`);
});

// Finish the requests in progress when the container is stopped.
process.once("SIGTERM", () => server.close());
