import { bagLimits, mostDiscount } from "@romantize/core";
import { saleDays } from "../store/sales.ts";
import type { Store } from "../store/store.ts";

/** What superbaileys asks before it connects, and the limits that a sale has to respect here. */
export const describeStore = ({ test }: Pick<Store, "test">) => ({
  contract: "1",
  name: "Romantize",
  test,
  currency: "BRL",
  limits: {
    maxItems: bagLimits.sizes,
    maxQuantity: bagLimits.units,
    maxDiscountPercent: mostDiscount * 100,
    linkDays: saleDays,
  },
});
