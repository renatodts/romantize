import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createRequestHandler, type ServerBuild } from "react-router";

/** Serves the prerendered pages and files in `clientDir`, and renders anything else. */
export function createSite(build: ServerBuild, clientDir: string) {
  const root = resolve(clientDir);
  const render = createRequestHandler(build, "production");
  const site = new Hono();

  // A page folder answers only with its trailing slash, the address printed on the packaging.
  site.use(async (c, next) => {
    const url = new URL(c.req.url);
    if (url.pathname.endsWith("/")) return next();
    let page: string;
    try {
      page = resolve(join(root, decodeURIComponent(url.pathname), "index.html"));
    } catch {
      return next();
    }
    if (!page.startsWith(root + sep) || !existsSync(page)) return next();
    return c.redirect(`${url.pathname.replace(/^\/+/, "/")}/${url.search}`, 301);
  });

  site.use(serveStatic({ root }));
  site.all("*", (c) => render(c.req.raw));
  return site;
}
