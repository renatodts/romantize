import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/** Blocks the Google tag, so a test run never counts as a visit in the analytics. */
export const test = base.extend({
  context: async ({ context }, use) => {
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
