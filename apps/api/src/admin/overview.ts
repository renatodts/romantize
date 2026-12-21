import { type CompanyForm, type Missing, type Overview, sizeGaps } from "@romantize/core";
import type { Queries } from "../database.ts";
import { readLog } from "./log.ts";
import { listProducts } from "./products.ts";
import { readSettings } from "./settings.ts";

/** Without these the law does not let the store sell online. */
const companyFields: (keyof CompanyForm)[] = [
  "legalName",
  "cnpj",
  "street",
  "number",
  "district",
  "city",
  "state",
  "cep",
  "email",
];

export async function readOverview(queries: Queries): Promise<Overview> {
  const { company, shipping } = await readSettings(queries);
  const missing: Missing[] = companyFields
    .filter((field) => !company[field])
    .map((field) => ({ area: "company", field }));
  if (!shipping.originCep) missing.push({ area: "shipping", field: "originCep" });
  if (!shipping.preparationDays) missing.push({ area: "shipping", field: "preparationDays" });

  for (const product of await listProducts(queries)) {
    if (!product.published) continue;
    for (const size of product.sizes) {
      const about = { productId: product.id, product: product.name, size: size.label };
      const gaps = sizeGaps(size);
      const ofProduct = gaps.filter((gap) => gap !== "stock");
      if (ofProduct.length > 0) missing.push({ area: "product", ...about, gaps: ofProduct });
      if (gaps.includes("stock")) missing.push({ area: "stock", ...about, gaps: ["stock"] });
    }
  }
  return { missing, changes: await readLog(queries, 20) };
}
