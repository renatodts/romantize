import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { etag } from "hono/etag";
import { createRequestHandler, type ServerBuild } from "react-router";

interface SiteEnv {
  /** The commit this site was built from. */
  VERSION?: string;
  /** `test` for the test address. Anything else is the real site. */
  SITE_ENV?: string;
}

/** Serves the prerendered pages and files in `clientDir`, and renders anything else. */
export function createSite(build: ServerBuild, clientDir: string, env: SiteEnv = {}) {
  const root = resolve(clientDir);
  const render = createRequestHandler(build, "production");
  const site = new Hono();

  site.use(compress(), etag());

  site.use(async (c, next) => {
    await next();
    c.header("X-Version", env.VERSION ?? "dev");
    if (env.SITE_ENV === "test") {
      // Not a real visit, and not a page to find in a search. The policy blocks the Google tag.
      c.header("X-Robots-Tag", "noindex, nofollow");
      c.header("Content-Security-Policy", "script-src 'self' 'unsafe-inline'");
    }
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Cache-Control", c.res.ok ? cacheRule(c.req.path) : "no-store");
  });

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

function cacheRule(path: string) {
  // Compiled files carry a hash of their content in the name.
  if (path.startsWith("/static/")) return "public, max-age=31536000, immutable";
  if (path.includes("/assets/")) return "public, max-age=86400";
  return "public, max-age=0, must-revalidate";
}
