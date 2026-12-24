import { bagLimits, mostDiscount } from "@romantize/core";
import { saleDays } from "../store/sales.ts";
import type { Store } from "../store/store.ts";

/** ISO 4217. Prices, payment, shipping and pages here only know reais, so it is not a setting. */
export const currency = "BRL";

/** What superbaileys asks before it connects, and the limits that a sale has to respect here. */
export const describeStore = ({ test }: Pick<Store, "test">) => ({
  contract: "1",
  name: "Romantize",
  test,
  currency,
  limits: {
    maxItems: bagLimits.sizes,
    maxQuantity: bagLimits.units,
    maxDiscountPercent: mostDiscount * 100,
    linkDays: saleDays,
  },
});
