import { type CompanyForm, type Missing, type Overview, type PanelSettings, type ShippingForm, sizeGaps } from "@romantize/core";
import type { Queries } from "../database.ts";
import { readLog } from "./log.ts";
import { countWaiting } from "../store/team-orders.ts";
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

const shippingFields: (keyof ShippingForm)[] = ["originCep", "preparationDays"];

export const companyGaps = ({ company }: PanelSettings) => companyFields.filter((field) => !company[field]);
export const shippingGaps = ({ shipping }: PanelSettings) => shippingFields.filter((field) => !shipping[field]);

export async function readOverview(queries: Queries): Promise<Overview> {
  const settings = await readSettings(queries);
  const missing: Missing[] = [
    ...companyGaps(settings).map((field) => ({ area: "company" as const, field })),
    ...shippingGaps(settings).map((field) => ({ area: "shipping" as const, field })),
  ];

  for (const product of await listProducts(queries)) {
    if (!product.published) continue;
    for (const size of product.sizes) {
      const about = { productId: product.id, product: product.name, size: size.label };
      const gaps = sizeGaps(size, product);
      const ofProduct = gaps.filter((gap) => gap !== "stock");
      if (ofProduct.length > 0) missing.push({ area: "product", ...about, gaps: ofProduct });
      if (gaps.includes("stock")) missing.push({ area: "stock", ...about, gaps: ["stock"] });
    }
  }
  return { missing, changes: await readLog(queries, 20), orders: await countWaiting(queries) };
}
