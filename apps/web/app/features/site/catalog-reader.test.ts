import type { Catalog } from "@romantize/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { candle, collection } from "./candle.testing.ts";
import { createCatalogReader } from "./catalog-reader.ts";

const catalog = (whatsapp: string): Catalog => ({
  store: { legalName: "", cnpj: "", address: "", email: "", whatsapp, selling: false, open: false, test: false, pickupDays: null, cards: null, accounts: false },
  products: [candle({})],
  collections: [collection({})],
  banners: { velas: { title: "Velas", text: "", wide: null, tall: null } },
});

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

test("keeps the last answer for ten minutes, and the number for longer", async () => {
  let answer = () => Promise.resolve(Response.json(catalog("551")));
  let minutes = 0;
  const read = createCatalogReader({ url: "x", fetch: () => answer(), now: () => minutes * 60_000 });
  expect(await read()).toEqual({ ...catalog("551"), state: "fresh" });

  answer = () => Promise.resolve(Response.json(catalog("552")));
  expect((await read()).store?.whatsapp).toBe("552");

  answer = () => Promise.resolve(new Response("", { status: 500 }));
  minutes = 10;
  expect(await read()).toEqual({ ...catalog("552"), state: "kept" });

  minutes = 10.1;
  expect(await read()).toEqual({ ...catalog("552"), products: [], collections: [], state: "none" });

  answer = () => Promise.resolve(Response.json(catalog("553")));
  expect((await read()).state).toBe("fresh");
});

test("without any answer yet there is no product and no number", async () => {
  const read = createCatalogReader({ url: "x", fetch: () => Promise.reject(new Error("refused")) });
  expect(await read()).toEqual({ products: [], collections: [], banners: {}, store: null, state: "none" });
});

test("an API that does not answer in time counts as down", async () => {
  const read = createCatalogReader({
    url: "x",
    timeoutMs: 20,
    fetch: (_, init) =>
      new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("timeout")))),
  });
  expect((await read()).state).toBe("none");
});

test("an answer from an API older than the site does not count", async () => {
  const { collections: _, ...older } = catalog("551");
  const read = createCatalogReader({ url: "x", fetch: () => Promise.resolve(Response.json(older)) });
  expect((await read()).state).toBe("none");
});
