import type { Catalog, CatalogBanner, CatalogCollection, CatalogProduct, CatalogSize } from "@romantize/core";
import { bagLimits, formatCep, formatCnpj } from "@romantize/core";
import type { Queries } from "./database.ts";
import type { Store } from "./store/store.ts";
import { freeUnits, isPacked, isSelling, saleOf } from "./store/sale.ts";

interface SettingsRow {
  legal_name: string;
  cnpj: string;
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  email: string;
  whatsapp: string;
  pickup: boolean;
  preparation_days: number | null;
}

/** The address a photo is served at. The site already has the files of the seeded ones. */
export const photoSrc = (table = "photos") => `COALESCE(${table}.path, '/api/photos/' || ${table}.id)`;

/** The photo a column points at, or null. */
const image = (column: string) => `(SELECT json_build_object(
  'src', ${photoSrc()}, 'width', photos.width, 'height', photos.height) FROM photos WHERE photos.id = ${column})`;

type ProductRow = Omit<CatalogProduct, "sizes"> & {
  sizes: (Omit<CatalogSize, "sale" | "available"> & { packed: boolean; free: number })[];
};

/** What is published. `store` is null while the site does not sell online. */
export async function readCatalog(
  database: Queries,
  store: Pick<Store, "test" | "sells" | "cards"> | null = null,
  accounts = false,
): Promise<Catalog> {
  const selling = await isSelling(store, database);
  const products = await database.query<ProductRow>(
    `
    SELECT products.slug, products.collection, collections.slug AS "collectionSlug",
      collections.name AS "collectionName", products.name, products.scent, products.mood, products.description,
      json_agg(json_build_object(
        'id', product_sizes.id,
        'label', product_sizes.label,
        'packed', ${isPacked},
        'free', ${freeUnits("$1")},
        'priceCents', product_sizes.price_cents,
        'burnHours', product_sizes.burn_hours,
        'photo', json_build_object(
          'src', ${photoSrc()},
          'alt', product_sizes.photo_alt,
          'width', photos.width,
          'height', photos.height
        )
      ) ORDER BY product_sizes.position) AS sizes,
      (SELECT COALESCE(json_agg(json_build_object(
          'src', ${photoSrc("extra")},
          'alt', product_photos.alt,
          'width', extra.width,
          'height', extra.height
        ) ORDER BY product_photos.position), '[]')
        FROM product_photos JOIN photos AS extra ON extra.id = product_photos.photo_id
        WHERE product_photos.product_id = products.id) AS photos
    FROM products
    JOIN collections ON collections.id = products.collection
    JOIN product_sizes ON product_sizes.product_id = products.id
      AND product_sizes.removed_at IS NULL AND product_sizes.price_cents IS NOT NULL
    JOIN photos ON photos.id = product_sizes.photo_id
    WHERE products.published
    GROUP BY products.id, collections.id
    ORDER BY collections.position, products.position`,
    [store?.test ?? false],
  );
  const collections = await database.query<CatalogCollection>(`
    SELECT id, slug, name, text,
      json_build_object('wide', ${image("home_wide_id")}, 'tall', ${image("home_tall_id")}) AS home,
      json_build_object('wide', ${image("page_wide_id")}, 'tall', ${image("page_tall_id")}) AS page
    FROM collections ORDER BY position`);
  const banners = await database.query<CatalogBanner & { place: string }>(`
    SELECT place, title, text, ${image("wide_id")} AS wide, ${image("tall_id")} AS tall FROM banners`);
  const settings = await database.query<SettingsRow>("SELECT * FROM store_settings");
  const row = settings.rows[0];
  if (!row) throw new Error("store_settings has no row");
  return {
    store: {
      legalName: row.legal_name,
      cnpj: formatCnpj(row.cnpj),
      address: address(row),
      email: row.email,
      whatsapp: row.whatsapp,
      selling,
      open: store !== null,
      test: store?.test ?? false,
      pickupDays: selling && row.pickup ? row.preparation_days : null,
      cards: selling ? (store?.cards ?? null) : null,
      accounts,
    },
    products: products.rows.map((product) => ({
      ...product,
      sizes: product.sizes.map(({ packed, free, ...size }) => {
        const sale = selling ? saleOf({ packed, free }) : "off";
        return { ...size, sale, available: sale === "open" ? Math.min(free, bagLimits.units) : 0 };
      }),
    })),
    collections: collections.rows,
    banners: Object.fromEntries(banners.rows.map(({ place, ...banner }) => [place, banner])),
  };
}

/** One line, with only the parts that are filled in. */
function address(row: SettingsRow) {
  const present = (parts: string[], separator: string) => parts.filter(Boolean).join(separator);
  return present(
    [
      present([row.street, row.number, row.complement], ", "),
      row.district,
      present([row.city, row.state], "/"),
      row.cep && `CEP ${formatCep(row.cep)}`,
    ],
    " · ",
  );
}

export async function readPhoto(database: Queries, id: string) {
  const { rows } = await database.query<{ data: Uint8Array | null }>(
    "SELECT data FROM photos WHERE id = $1",
    [id],
  );
  return rows[0]?.data ?? null;
}
