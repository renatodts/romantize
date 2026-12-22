import type { Catalog, Failure, Overview, PanelBanner, PanelCollection, PanelProduct } from "@romantize/core";
import { expect, test } from "vitest";
import { createTestPanel, errorOf } from "../staff/staff.testing.ts";

const panel = await createTestPanel();
const { browser: ana } = await panel.join("ana@example.com");

const json = async <T>(response: Response | Promise<Response>) => (await (await response).json()) as T;
const catalog = () => json<Catalog>(panel.api.request("/api/catalog"));
const list = () => json<PanelCollection[]>(ana.get("/admin/collections"));
const names = async () => (await catalog()).collections.map(({ name }) => name);
const lastChange = async () => (await json<Overview>(ana.get("/admin/overview"))).changes[0];
const fieldsOf = async (response: Response) => {
  expect(response.status).toBe(400);
  return (await json<Failure>(response)).error.fields;
};

function formOf({ version, name, text, homeWide, homeTall, pageWide, pageTall }: PanelCollection) {
  return {
    version,
    name,
    text,
    homeWideId: homeWide?.id ?? null,
    homeTallId: homeTall?.id ?? null,
    pageWideId: pageWide?.id ?? null,
    pageTallId: pageTall?.id ?? null,
  };
}

test("a new collection gets its own address, last, and keeps it when renamed", async () => {
  const response = await ana.post("/admin/collections", { name: "Dia das Mães" });
  expect(response.status).toBe(201);
  const created = await json<PanelCollection>(response);
  expect(created).toMatchObject({ slug: "dia-das-maes", text: "", onSite: 0, homeWide: null });
  expect(await names()).toEqual(["Pequenos Rituais", "Natal", "Dia das Mães"]);

  expect(await fieldsOf(await ana.post("/admin/collections", { name: "dia das mães" }))).toEqual({ name: "duplicate" });
  expect(await fieldsOf(await ana.post("/admin/collections", { name: " " }))).toEqual({ name: "required" });
  const twin = await json<PanelCollection>(ana.post("/admin/collections", { name: "Dia das Maes" }));
  expect(twin.slug).toBe("dia-das-maes-2");

  const path = `/admin/collections/${created.id}`;
  expect(await fieldsOf(await ana.put(path, { ...formOf(created), name: "NATAL" }))).toEqual({ name: "duplicate" });
  const renamed = await ana.put(path, { ...formOf(created), name: "Mães", text: "para agradecer" });
  expect(await json(renamed)).toMatchObject({ name: "Mães", slug: "dia-das-maes", text: "para agradecer" });
  expect(await errorOf(await ana.put(path, formOf(created)))).toBe("409 changed_elsewhere");
  expect(await lastChange()).toMatchObject({
    area: "collection",
    subject: "Mães",
    changes: [
      { field: "name", from: "Dia das Mães", to: "Mães" },
      { field: "text", from: "", to: "para agradecer" },
    ],
  });
  expect(await errorOf(await ana.get("/admin/collections/nenhuma"))).toBe("404 not_found");
  expect(await errorOf(await ana.put("/admin/collections/nenhuma", formOf(created)))).toBe("404 not_found");
});

test("the order changes the site, and never over an order the person did not see", async () => {
  const expected = (await list()).map(({ id }) => id);
  const ids = [...expected].reverse();
  const saved = await json<PanelCollection[]>(ana.put("/admin/collections/order", { ids, expected }));
  expect(saved.map(({ id }) => id)).toEqual(ids);
  expect(await names()).toEqual(["Dia das Maes", "Mães", "Natal", "Pequenos Rituais"]);
  expect((await catalog()).products[0]?.name).toBe("Grande Alegria");
  expect((await lastChange())?.changes[0]?.to).toBe("Dia das Maes, Mães, Natal, Pequenos Rituais");

  for (const body of [
    { ids: expected, expected },
    { ids: ids.slice(1), expected: ids },
    { ids: [...ids.slice(1), ids[1]], expected: ids },
    {},
  ]) {
    expect(await errorOf(await ana.put("/admin/collections/order", body))).toBe("409 changed_elsewhere");
  }
  await ana.put("/admin/collections/order", { ids: expected, expected: ids });
  expect(await names()).toEqual(["Pequenos Rituais", "Natal", "Mães", "Dia das Maes"]);
});

test("a candle moves to another collection, last in it, at the same address", async () => {
  const { id } = (await list()).find(({ name }) => name === "Natal")!;
  const products = await json<PanelProduct[]>(ana.get("/admin/products"));
  const calma = products.find(({ name }) => name === "Calma")!;
  const sizes = calma.sizes.map((size) => ({ ...size, price: "50", photoId: size.photo?.id }));
  const saved = await ana.put(`/admin/products/${calma.id}`, { ...calma, sizes, photos: undefined, collection: id });
  expect(saved.status).toBe(200);
  const natal = (await catalog()).products.filter(({ collectionName }) => collectionName === "Natal");
  expect(natal.map(({ slug }) => slug)).toEqual(["grande-alegria", "tesouros", "belem", "calma"]);
  expect(natal[3]).toMatchObject({ collection: "natal-2026", collectionSlug: "natal-2026" });
  expect((await list()).map(({ onSite }) => onSite)).toEqual([2, 4, 0, 0]);
  expect((await lastChange())?.changes).toContainEqual({ field: "collection", from: "Pequenos Rituais", to: "Natal" });
});

test("banners start as the site had them, and each photo changes its own place", async () => {
  const { collections, banners } = await catalog();
  expect(collections[1]).toMatchObject({
    slug: "natal-2026",
    text: "para celebrar",
    home: { wide: { src: "/assets/placeholders/home-natal-wide.jpg", width: 1920, height: 1080 } },
    page: { tall: { src: "/assets/placeholders/colecao-natal-tall.jpg", width: 1080, height: 1350 } },
  });
  expect(banners.historia).toMatchObject({
    title: "Nossa história",
    text: "Não vendemos velas. Criamos pausas.",
    tall: { src: "/assets/placeholders/home-historia-tall.jpg", width: 1080, height: 1920 },
  });

  const [velas, historia] = await json<PanelBanner[]>(ana.get("/admin/banners"));
  const form = { version: velas!.version, title: "Velas", text: "", wideId: historia!.wide!.id, tallId: null };
  expect((await ana.put("/admin/banners/velas", form)).status).toBe(200);
  expect((await catalog()).banners.velas).toEqual({
    title: "Velas",
    text: "",
    wide: { src: "/assets/placeholders/home-historia-wide.jpg", width: 1920, height: 1080 },
    tall: null,
  });
  expect((await catalog()).banners.historia).toEqual(banners.historia);
  expect(await errorOf(await ana.put("/admin/banners/velas", form))).toBe("409 changed_elsewhere");
  const ghost = "00000000-0000-0000-0000-000000000000";
  const wrong = { ...form, version: form.version + 1, title: "", wideId: ghost, tallId: "x" };
  expect(await fieldsOf(await ana.put("/admin/banners/velas", wrong))).toEqual({
    title: "required",
    wide: "invalid",
    tall: "invalid",
  });
  expect(await errorOf(await ana.put("/admin/banners/outro", form))).toBe("404 not_found");

  const natal = (await list())[1]!;
  const path = `/admin/collections/${natal.id}`;
  const next = { ...formOf(natal), homeWideId: historia!.wide!.id, pageTallId: null };
  expect((await ana.put(path, next)).status).toBe(200);
  const shown = (await catalog()).collections[1]!;
  expect(shown.home.wide?.src).toBe("/assets/placeholders/home-historia-wide.jpg");
  expect(shown.page.tall).toBeNull();
  expect(shown.home.tall).toEqual(collections[1]!.home.tall);
  expect((await lastChange())?.changes.map(({ field }) => field)).toEqual(["homeWide", "pageTall"]);

  // The same save again changes nothing, and tells nothing.
  const before = await lastChange();
  expect((await ana.put(path, { ...next, version: next.version + 1 })).status).toBe(200);
  expect(await lastChange()).toEqual(before);
});

test("a new collection never takes the address that older filter links use for another", async () => {
  const natal = (await list()).find(({ slug }) => slug === "natal-2026")!;
  await ana.put(`/admin/collections/${natal.id}`, { ...formOf(natal), name: "Natal 2026" });
  expect(await json(ana.post("/admin/collections", { name: "Natal" }))).toMatchObject({ slug: "natal-2" });
});
