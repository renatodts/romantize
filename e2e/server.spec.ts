import { readFileSync } from "node:fs";
import { expect, readingUrl, test } from "./test";

const pages = [
  { url: "/", sources: ["site/site.css", "home/home.css"] },
  {
    url: readingUrl("grande-alegria"),
    sources: ["natal/reading.css", "natal/candles/grande-alegria.css", "natal/contact-dialog.css"],
  },
];

for (const { url, sources } of pages) {
  test(`${url} keeps the width queries older browsers understand`, async ({ request }) => {
    const html = await (await request.get(url)).text();
    const built = await Promise.all(
      [...html.matchAll(/<link rel="stylesheet" href="(\/static\/[^"]+)"/g)].map(async ([, href]) =>
        (await request.get(href ?? "")).text(),
      ),
    );
    const source = sources.map((file) => readFileSync(`apps/web/app/features/${file}`, "utf8"));
    const queries = (css: string[]) => css.join("\n").match(/\((?:min|max)-width:[^)]+\)/g);
    expect(queries(source)?.length).toBeGreaterThan(0);
    expect(queries(built)).toEqual(queries(source));
  });
}

test("each kind of file has its own cache rule, and all have the security headers", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const compiled = html.match(/\/static\/[^"]+\.css/)?.[0] ?? "";
  const rules = {
    "/": "public, max-age=0, must-revalidate",
    [readingUrl("belem")]: "public, max-age=0, must-revalidate",
    "/assets/hero.jpg": "public, max-age=86400",
    "/natal-2026/belem/assets/hero.jpg": "public, max-age=86400",
    [compiled]: "public, max-age=31536000, immutable",
    "/nothing-here": "no-store",
  };
  for (const [path, rule] of Object.entries(rules)) {
    const headers = (await request.get(path)).headers();
    expect(headers["cache-control"], path).toBe(rule);
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
  }
});
