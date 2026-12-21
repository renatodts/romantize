import type { Catalog, CatalogProduct } from "@romantize/core";
import { formatCep, formatCnpj } from "@romantize/core";
import type { Queries } from "./database.ts";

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
}

/** The address a photo is served at. The site already has the files of the seeded ones. */
export const photoSrc = "COALESCE(photos.path, '/api/photos/' || photos.id)";

export async function readCatalog(database: Queries): Promise<Catalog> {
  const products = await database.query<CatalogProduct>(`
    SELECT products.slug, products.collection, products.name, products.scent, products.mood,
      json_agg(json_build_object(
        'label', product_sizes.label,
        'priceCents', product_sizes.price_cents,
        'photo', json_build_object(
          'src', ${photoSrc},
          'alt', product_sizes.photo_alt,
          'width', photos.width,
          'height', photos.height
        )
      ) ORDER BY product_sizes.position) AS sizes
    FROM products
    JOIN product_sizes ON product_sizes.product_id = products.id
      AND product_sizes.removed_at IS NULL AND product_sizes.price_cents IS NOT NULL
    JOIN photos ON photos.id = product_sizes.photo_id
    WHERE products.published
    GROUP BY products.id
    ORDER BY products.collection, products.position`);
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
    },
    products: products.rows,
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
