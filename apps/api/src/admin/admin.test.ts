import type {
  Catalog,
  Failure,
  Overview,
  PanelProduct,
  PanelSettings,
  ProductForm,
  StockMovement,
} from "@romantize/core";
import { beforeAll, describe, expect, test } from "vitest";
import { Browser, createTestPanel, errorOf } from "../staff/staff.testing.ts";

let panel: Awaited<ReturnType<typeof createTestPanel>>;
let ana: Browser;
beforeAll(async () => {
  panel = await createTestPanel();
  ({ browser: ana } = await panel.join("ana@example.com"));
});

const read = async <T>(path: string) => (await (await ana.get(path)).json()) as T;
const products = () => read<PanelProduct[]>("/admin/products");
const named = async (name: string) => {
  const product = (await products()).find((item) => item.name === name);
  if (!product) throw new Error(`no product ${name}`);
  return product;
};
const onSite = async (slug: string) => {
  const catalog = (await (await panel.api.request("/api/catalog")).json()) as Catalog;
  return catalog.products.find((product) => product.slug === slug);
};
const fieldsOf = async (response: Response) => {
  expect(response.status).toBe(400);
  return ((await response.json()) as Failure).error.fields;
};

function formOf(product: PanelProduct): ProductForm {
  const text = (value: number | null) => String(value ?? "");
  return {
    version: product.version,
    name: product.name,
    scent: product.scent,
    mood: product.mood,
    published: product.published,
    sizes: product.sizes.map((size) => ({
      id: size.id,
      label: size.label,
      price: size.priceCents ? String(size.priceCents / 100).replace(".", ",") : "",
      weight: text(size.weightG),
      length: text(size.lengthCm),
      width: text(size.widthCm),
      height: text(size.heightCm),
      photoId: size.photo?.id ?? null,
      photoAlt: size.photoAlt,
    })),
  };
}

test("every route is closed without a session", async () => {
  const stranger = new Browser(panel.api);
  const id = "00000000-0000-0000-0000-000000000000";
  for (const [method, path] of [
    ["GET", "/admin/me"],
    ["GET", "/admin/overview"],
    ["GET", "/admin/products"],
    ["POST", "/admin/products"],
    ["GET", `/admin/products/${id}`],
    ["PUT", `/admin/products/${id}`],
    ["POST", "/admin/photos"],
    ["GET", "/admin/stock"],
    ["POST", `/admin/stock/${id}`],
    ["GET", `/admin/stock/${id}/movements`],
    ["GET", "/admin/collections"],
    ["POST", "/admin/collections"],
    ["PUT", "/admin/collections/order"],
    ["GET", "/admin/collections/rituais"],
    ["PUT", "/admin/collections/rituais"],
    ["GET", "/admin/banners"],
    ["GET", "/admin/banners/velas"],
    ["PUT", "/admin/banners/velas"],
    ["GET", "/admin/settings"],
    ["PUT", "/admin/settings/company"],
    ["PUT", "/admin/settings/shipping"],
    ["GET", "/admin/board"],
    ["GET", "/admin/board/waiting"],
    ["GET", "/admin/board/list"],
    ["GET", `/admin/sales/${id}`],
    ["POST", `/admin/sales/${id}/messages`],
    ["DELETE", `/admin/messages/${id}`],
    ["GET", "/admin/orders/1001"],
    ...["preparing", "invoice", "sent", "delivered", "returned", "kept", "messages", "checked"].map(
      (step) => ["POST", `/admin/orders/1001/${step}`] as const,
    ),
    ["GET", "/admin/anything"],
  ] as const) {
    expect(await errorOf(await stranger.send(method, path, method === "GET" ? undefined : {})), path).toBe(
      "401 signed_out",
    );
  }
  expect(await errorOf(await ana.get("/admin/anything"))).toBe("404 not_found");
  // The store is off in these tests.
  for (const path of ["/admin/board", "/admin/board/waiting", "/admin/board/list", "/admin/orders/1001", `/admin/sales/${id}`]) {
    expect(await errorOf(await ana.get(path)), path).toBe("503 store_off");
  }
});

describe("products", () => {
  test("a saved price is on the site at the next visit, and in the log", async () => {
    const calma = await named("Calma");
    const form = formOf(calma);
    form.sizes[0] = { ...form.sizes[0]!, price: "54,90", weight: "310", length: "9", width: "9", height: "11" };
    const response = await ana.put(`/admin/products/${calma.id}`, form);
    expect(response.status).toBe(200);
    expect(((await response.json()) as PanelProduct).sizes[0]).toMatchObject({
      priceCents: 5490,
      weightG: 310,
      lengthCm: 9,
      widthCm: 9,
      heightCm: 11,
    });
    expect((await onSite("calma"))?.sizes.map((size) => size.priceCents)).toEqual([5490, 6500]);
    const { changes } = await read<Overview>("/admin/overview");
    expect(changes[0]).toMatchObject({ by: "Ana", area: "product", subject: "Calma" });
    expect(changes[0]?.changes).toContainEqual({ field: "priceCents", size: "100 g", from: 5000, to: 5490 });
    expect(changes[0]?.changes).toHaveLength(5);
  });

  test("a change made elsewhere is never overwritten", async () => {
    const calma = await named("Calma");
    const form = formOf(calma);
    expect((await ana.put(`/admin/products/${calma.id}`, { ...form, mood: "Primeira" })).status).toBe(200);
    expect(await errorOf(await ana.put(`/admin/products/${calma.id}`, { ...form, mood: "Segunda" }))).toBe(
      "409 changed_elsewhere",
    );
    expect((await named("Calma")).mood).toBe("Primeira");
  });

  test("each wrong field is named, and nothing is saved", async () => {
    const doce = await named("Doce Entardecer");
    const form = formOf(doce);
    form.name = " ";
    form.sizes[0] = { ...form.sizes[0]!, price: "0", weight: "meio quilo" };
    form.sizes[1] = { ...form.sizes[1]!, label: "100 G", photoId: null, photoAlt: "" };
    expect(await fieldsOf(await ana.put(`/admin/products/${doce.id}`, form))).toEqual({
      name: "required",
      "sizes.0.price": "invalid",
      "sizes.0.weight": "invalid",
      "sizes.1.label": "duplicate",
      "sizes.1.photo": "required",
      "sizes.1.photoAlt": "required",
    });
    expect(await fieldsOf(await ana.put(`/admin/products/${doce.id}`, { ...formOf(doce), sizes: [] }))).toEqual({
      sizes: "required",
    });
    const ghost = formOf(doce);
    ghost.sizes[0] = { ...ghost.sizes[0]!, photoId: "00000000-0000-0000-0000-000000000000" };
    expect(await fieldsOf(await ana.put(`/admin/products/${doce.id}`, ghost))).toEqual({ "sizes.0.photo": "invalid" });
    expect(await named("Doce Entardecer")).toEqual(doce);
  });

  test("a size of another product cannot be taken", async () => {
    const [doce, clara] = [await named("Doce Entardecer"), await named("Clara Manhã")];
    const form = formOf(doce);
    form.sizes[0] = { ...form.sizes[0]!, id: clara.sizes[0]!.id };
    expect(await fieldsOf(await ana.put(`/admin/products/${doce.id}`, form))).toEqual({ sizes: "invalid" });
    expect(await named("Clara Manhã")).toEqual(clara);
  });

  test("sizes trade names and order, one is removed and one is added; the removed one keeps its record", async () => {
    const clara = await named("Clara Manhã");
    const form = formOf(clara);
    const [small, large] = form.sizes as [ProductForm["sizes"][0], ProductForm["sizes"][0]];
    form.sizes = [{ ...large, label: "100 g" }, { ...small, label: "170 g" }];
    const traded = (await (await ana.put(`/admin/products/${clara.id}`, form)).json()) as PanelProduct;
    expect(traded.sizes.map((size) => [size.id, size.label])).toEqual([
      [large.id, "100 g"],
      [small.id, "170 g"],
    ]);

    const next = formOf(traded);
    next.sizes = [next.sizes[0]!, { ...next.sizes[1]!, id: undefined, price: "80" }];
    const saved = (await (await ana.put(`/admin/products/${clara.id}`, next)).json()) as PanelProduct;
    expect(saved.sizes.map((size) => [size.label, size.priceCents])).toEqual([
      ["100 g", 6500],
      ["170 g", 8000],
    ]);
    expect(saved.sizes[1]?.id).not.toBe(small.id);
    const { rows } = await panel.database.query(
      "SELECT label, price_cents, removed_at IS NOT NULL AS removed FROM product_sizes WHERE id = $1",
      [small.id],
    );
    expect(rows).toEqual([{ label: "170 g", price_cents: 5000, removed: true }]);
  });

  test("a new product starts off the site, last, and at its own address", async () => {
    const create = async (name: string) =>
      (await (await ana.post("/admin/products", { name, collection: "rituais" })).json()) as PanelProduct;
    const first = await create("Pão de Mel!");
    await create("Pao de mel");
    expect(first).toMatchObject({ name: "Pão de Mel!", published: false, sizes: [] });
    expect((await products()).filter((item) => item.collection === "rituais").at(-2)?.name).toBe("Pão de Mel!");
    expect(await onSite("pao-de-mel")).toBeUndefined();
    const { rows } = await panel.database.query("SELECT slug FROM products WHERE slug LIKE 'pao%' ORDER BY slug");
    expect(rows).toEqual([{ slug: "pao-de-mel" }, { slug: "pao-de-mel-2" }]);
    expect(await fieldsOf(await ana.post("/admin/products", { name: "", collection: "outra" }))).toEqual({
      name: "required",
      collection: "required",
    });
  });

  test("description, burn time and more photos reach the site, and an older page's save keeps them", async () => {
    const belem = await named("Belém");
    const old = formOf(belem);
    const [first, second] = [belem.sizes[0]!.photo!.id, (await named("Tesouros")).sizes[0]!.photo!.id];
    const response = await ana.put(`/admin/products/${belem.id}`, {
      ...old,
      description: "  Um vinho \t quente.\r\n\r\n\r\nPara a noite. ",
      sizes: [{ ...old.sizes[0]!, burnHours: "40" }],
      photos: [
        { photoId: second, alt: "Acesa" },
        { photoId: first, alt: "De perto" },
      ],
    });
    expect(response.status).toBe(200);
    const saved = (await response.json()) as PanelProduct;
    expect(saved.photos.map(({ id, alt }) => [id, alt])).toEqual([
      [second, "Acesa"],
      [first, "De perto"],
    ]);
    const expected = {
      description: "Um vinho quente.\nPara a noite.",
      sizes: [{ burnHours: 40 }],
      photos: [{ alt: "Acesa", src: "/assets/natal-tesouros.webp", width: 677, height: 720 }, { alt: "De perto" }],
    };
    expect(await onSite("belem")).toMatchObject(expected);

    // As the panel sent it before these fields existed.
    expect((await ana.put(`/admin/products/${belem.id}`, { ...formOf(saved), scent: "Vinho" })).status).toBe(200);
    expect(await onSite("belem")).toMatchObject({ ...expected, scent: "Vinho", collection: "natal-2026" });
    const { changes } = await read<Overview>("/admin/overview");
    expect(changes[1]?.changes.map(({ field }) => field)).toEqual(["description", "burnHours", "photos"]);
    expect(changes[0]?.changes).toEqual([{ field: "scent", from: "Vinho tinto", to: "Vinho" }]);

    const none = { ...formOf(await named("Belém")), description: "", photos: [] };
    none.sizes[0] = { ...none.sizes[0]!, burnHours: "" };
    await ana.put(`/admin/products/${belem.id}`, none);
    expect(await onSite("belem")).toMatchObject({ description: "", photos: [], sizes: [{ burnHours: null }] });
  });

  test("wrong details are named, and nothing is saved", async () => {
    const belem = await named("Belém");
    const form = formOf(belem);
    const ghost = "00000000-0000-0000-0000-000000000000";
    const send = (part: object) => ana.put(`/admin/products/${belem.id}`, { ...form, ...part });
    for (const burnHours of ["0", "501", "2,5", "muitas"]) {
      expect(await fieldsOf(await send({ sizes: [{ ...form.sizes[0]!, burnHours }] }))).toEqual({
        "sizes.0.burnHours": "invalid",
      });
    }
    expect(
      await fieldsOf(
        await send({
          collection: "outra",
          description: "a".repeat(1501),
          photos: [{ photoId: ghost, alt: "x" }, { photoId: "x", alt: "" }, { alt: "x" }],
        }),
      ),
    ).toEqual({
      collection: "required",
      description: "too_long",
      "photos.0.photo": "invalid",
      "photos.1.photo": "invalid",
      "photos.1.alt": "required",
      "photos.2.photo": "required",
    });
    const many = Array(11).fill({ photoId: belem.sizes[0]!.photo!.id, alt: "x" });
    expect(await fieldsOf(await send({ photos: many }))).toEqual({ photos: "invalid" });
    expect(await named("Belém")).toEqual(belem);
  });

  test("saving without a change writes nothing in the log", async () => {
    const tesouros = await named("Tesouros");
    const count = async () => (await read<Overview>("/admin/overview")).changes.length;
    const before = await count();
    expect((await ana.put(`/admin/products/${tesouros.id}`, formOf(tesouros))).status).toBe(200);
    expect(await count()).toBe(before);
  });
});

describe("stock", () => {
  test("a count is stored with who, when, from what and to what", async () => {
    const size = (await named("Belém")).sizes[0]!;
    const count = (quantity: string, expected: number, reason = "production") =>
      ana.post(`/admin/stock/${size.id}`, { quantity, expected, reason });
    expect(await (await count("12", 0)).json()).toEqual({ stock: 12 });
    expect(await errorOf(await count("20", 0))).toBe("409 changed_elsewhere");
    expect(await (await count("11", 12, "loss")).json()).toEqual({ stock: 11 });
    const movements = await read<StockMovement[]>(`/admin/stock/${size.id}/movements`);
    expect(movements).toMatchObject([
      { by: "Ana", from: 12, to: 11, reason: "loss" },
      { by: "Ana", from: 0, to: 12, reason: "production" },
    ]);
    expect(Date.now() - Date.parse(movements[0]!.at)).toBeLessThan(60_000);
    expect((await named("Belém")).sizes[0]?.stock).toBe(11);
  });

  test.each([
    ["-1", "invalid"],
    ["1,5", "invalid"],
    ["100001", "invalid"],
    ["", "required"],
    ["11", "unchanged"],
  ])("refuses the count %j", async (quantity, problem) => {
    const size = (await named("Belém")).sizes[0]!;
    const response = await ana.post(`/admin/stock/${size.id}`, { quantity, expected: 11, reason: "count" });
    expect(await fieldsOf(response)).toEqual({ quantity: problem });
  });

  test("needs a known reason and a current size", async () => {
    const size = (await named("Belém")).sizes[0]!;
    const body = { quantity: "3", expected: 11, reason: "other" };
    expect(await fieldsOf(await ana.post(`/admin/stock/${size.id}`, body))).toEqual({ reason: "required" });
    const ghost = "00000000-0000-0000-0000-000000000000";
    expect(await errorOf(await ana.post(`/admin/stock/${ghost}`, { ...body, reason: "count" }))).toBe("404 not_found");
  });
});

describe("settings", () => {
  test("company data reaches the site; wrong fields are named", async () => {
    const { version, company } = await read<PanelSettings>("/admin/settings");
    expect(company.whatsapp).toBe("+55 48 93618-2576");
    const wrong = { version, ...company, cnpj: "11.222.333/0001-82", stateRegister: "12", cep: "1", state: "XX", email: "a", whatsapp: "" };
    expect(await fieldsOf(await ana.put("/admin/settings/company", wrong))).toEqual({
      cnpj: "invalid",
      stateRegister: "invalid",
      cep: "invalid",
      state: "invalid",
      email: "invalid",
      whatsapp: "required",
    });
    const right = {
      version,
      ...company,
      legalName: "Romantize Ltda",
      cnpj: "11222333000181",
      stateRegister: "123.456.789",
      city: "Florianópolis",
      state: "sc",
      whatsapp: "(48) 99999-0000",
    };
    expect((await ana.put("/admin/settings/company", right)).status).toBe(200);
    expect(await errorOf(await ana.put("/admin/settings/company", right))).toBe("409 changed_elsewhere");
    // A page opened before the field existed does not erase it.
    const { stateRegister, ...older } = right;
    const saved = await ana.put("/admin/settings/company", { ...older, version: (await read<PanelSettings>("/admin/settings")).version });
    expect(((await saved.json()) as PanelSettings).company.stateRegister).toBe(stateRegister.replaceAll(".", ""));
    const { store } = (await (await panel.api.request("/api/catalog")).json()) as Catalog;
    expect(store).toEqual({
      legalName: "Romantize Ltda",
      cnpj: "11.222.333/0001-81",
      address: "Florianópolis/SC",
      email: "",
      whatsapp: "5548999990000",
      selling: false,
      open: false,
      test: false,
      pickupDays: null,
      accounts: false,
      cards: null,
    });
  });

  test("shipping is stored, and one form does not touch the other", async () => {
    const before = await read<PanelSettings>("/admin/settings");
    const send = (body: object) => ana.put("/admin/settings/shipping", { version: before.version, ...body });
    expect(await fieldsOf(await send({ originCep: "88010", preparationDays: "61", pickup: true }))).toEqual({
      originCep: "invalid",
      preparationDays: "invalid",
    });
    await send({ originCep: "88010000", preparationDays: "0", pickup: true });
    const after = await read<PanelSettings>("/admin/settings");
    expect(after.shipping).toEqual({ originCep: "88010-000", preparationDays: "0", pickup: true });
    expect(after.company).toEqual(before.company);
  });
});

test("the first page lists what is missing to sell", async () => {
  const { missing } = await read<Overview>("/admin/overview");
  expect(missing.filter((item) => item.area === "company" || item.area === "shipping")).toEqual(
    ["street", "number", "district", "cep", "email"].map((field) => ({ area: "company", field })),
  );
  const about = (product: string, size: string) =>
    missing
      .filter((item) => "product" in item && item.product === product && item.size === size)
      .flatMap((item) => ("gaps" in item ? item.gaps : []));
  expect(about("Calma", "100 g")).toEqual(["stock"]);
  expect(about("Calma", "170 g")).toEqual(["package", "stock"]);
  expect(about("Belém", "150 g")).toEqual(["package"]);
  expect(JSON.stringify(missing)).not.toContain("Pão de Mel");
});

test("a candle without stock control lacks no count, says so in the log, and an older page keeps it so", async () => {
  const calma = await named("Calma");
  expect((await products()).every(({ tracksStock }) => tracksStock)).toBe(true);
  const gaps = async () =>
    (await read<Overview>("/admin/overview")).missing.flatMap((item) =>
      "product" in item && item.product === "Calma" ? [[item.size, item.gaps]] : [],
    );
  expect(await gaps()).toContainEqual(["170 g", ["stock"]]);
  const save = async (part: Partial<ProductForm>) =>
    (await (await ana.put(`/admin/products/${calma.id}`, { ...formOf(await named("Calma")), ...part })).json()) as PanelProduct;

  expect((await save({ tracksStock: false })).tracksStock).toBe(false);
  expect(await gaps()).toEqual([["170 g", ["package"]]]);
  const { changes } = await read<Overview>("/admin/overview");
  expect(changes[0]?.changes).toEqual([{ field: "tracksStock", from: true, to: false }]);

  // As the panel sent it before this field existed, and with something that is not an answer.
  expect(await save({ mood: "Sem o campo" })).toMatchObject({ mood: "Sem o campo", tracksStock: false });
  expect((await save({ tracksStock: "sim" as never })).tracksStock).toBe(false);

  // It can still be counted, so that the number is right before it is valid again.
  const [size] = calma.sizes;
  await ana.post(`/admin/stock/${size?.id}`, { quantity: "4", expected: 0, reason: "count" });
  expect(await save({ tracksStock: true })).toMatchObject({ tracksStock: true, sizes: [{ stock: 4 }, { stock: 0 }] });
});

test("a change whose log cannot be written is undone", async () => {
  await panel.database.query("ALTER TABLE admin_log ADD CONSTRAINT refuse CHECK (area <> 'stock') NOT VALID");
  const size = (await named("Tesouros")).sizes[0]!;
  const response = await ana.post(`/admin/stock/${size.id}`, { quantity: "5", expected: 0, reason: "count" });
  expect(response.status).toBe(500);
  expect((await named("Tesouros")).sizes[0]?.stock).toBe(0);
  expect(await read(`/admin/stock/${size.id}/movements`)).toEqual([]);
});
