import { existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { etag } from "hono/etag";
import { createRequestHandler, type ServerBuild } from "react-router";
import { asksPassword, isOrder, isPurchase } from "./panel-path.ts";

interface SiteEnv {
  /** The commit this site was built from. */
  VERSION?: string;
  /** `test` for the test address. Anything else is the real site. */
  SITE_ENV?: string;
  /** The one address where the team panel and the accounts open. Unset, they open at any, as in development. */
  SITE_URL?: string;
}

/** The panel and the account run only this site's own files, and no other page may show them inside a frame. */
const ownPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

/** Where Mercado Pago's card form comes from. It opens only on the page of an order. */
const cardForm = "https://*.mercadopago.com https://*.mercadopago.com.br https://*.mercadolibre.com https://*.mlstatic.com";

const ownScripts = (pathname: string) =>
  `script-src 'self' 'unsafe-inline'${isOrder(pathname) ? ` ${cardForm}` : ""}`;

/** Serves the prerendered pages and files in `clientDir`, and renders anything else. */
export function createSite(build: ServerBuild, clientDir: string, env: SiteEnv = {}) {
  const root = resolve(clientDir);
  const render = createRequestHandler(build, "production");
  const site = new Hono();

  site.use(compress(), etag());

  site.use(async (c, next) => {
    await next();
    const { pathname } = new URL(c.req.url);
    const isTest = env.SITE_ENV === "test";
    c.header("X-Version", env.VERSION ?? "dev");
    // Not a real visit, and not a page to find in a search.
    if (isTest) c.header("X-Robots-Tag", "noindex, nofollow");
    // At the test address this also blocks the Google tag.
    const scripts = isTest || isPurchase(pathname) ? [ownScripts(pathname)] : [];
    c.header("Content-Security-Policy", [...scripts, "frame-ancestors 'none'"].join("; "));
    // The proxy ends the encryption and says here how the visitor came. Subdomains have other uses.
    if (c.req.header("x-forwarded-proto") === "https") c.header("Strict-Transport-Security", "max-age=31536000");
    const guarded = asksPassword(pathname);
    if (guarded) {
      c.header("X-Robots-Tag", "noindex, nofollow");
      c.header("Content-Security-Policy", ownPolicy);
    }
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Cache-Control", c.res.ok && !guarded ? cacheRule(c.req.path) : "no-store");
  });

  // Passwords are typed there, so they open only at their own address, where the connection is encrypted.
  if (env.SITE_URL) {
    const { origin, host, protocol } = new URL(env.SITE_URL);
    site.use(async (c, next) => {
      const path = new URL(c.req.url).pathname;
      if (!asksPassword(path)) return next();
      const plain = protocol === "https:" && c.req.header("x-forwarded-proto") === "http";
      if (c.req.header("host") === host && !plain) return next();
      return c.redirect(origin + path, 307);
    });
  }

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
