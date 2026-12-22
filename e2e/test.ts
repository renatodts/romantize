import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Blocks the Google tag, so a test run never counts as a visit in the analytics. The visitor has
 * already refused cookies, unless a test sets `cookies` to null to meet the notice.
 */
export const test = base.extend<{ cookies: "yes" | "no" | null }>({
  cookies: ["no", { option: true }],
  context: async ({ context, cookies }, use) => {
    if (cookies) {
      await context.addInitScript((choice) => localStorage.setItem("romantize-cookies", choice), cookies);
    }
    await context.route(/googletagmanager\.com/, (route) => route.abort());
    await use(context);
  },
});

export const readings = [
  { slug: "belem", name: "Belém", first: "Existem tantos lugares em que um rei poderia nascer." },
  { slug: "grande-alegria", name: "Grande Alegria", first: "Um menino nos foi dado." },
  { slug: "tesouros", name: "Tesouros", first: "Diante do Rei, o que oferecer?" },
] as const;

export const readingUrl = (slug: string) => `/natal-2026/${slug}/`;
