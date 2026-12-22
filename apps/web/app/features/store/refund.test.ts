import type { Order } from "@romantize/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Refund } from "./order-page";

const none = { shippingCents: 0, returnCents: 0, interestCents: 0 };
const page = (refund: Order["refund"], payment: Order["payment"]) =>
  renderToStaticMarkup(createElement(Refund, { order: { refund, payment } as Order })).replaceAll("\u00a0", " ");

describe("what the page of a canceled order says of the money", () => {
  test.each(["outside", "pix"] as const)("by %s: each cost that was taken, before and after the return", (payment) => {
    const kept = { ...none, shippingCents: 1890, returnCents: 2000 };
    for (const state of ["waiting", "done"] as const) {
      const html = page({ state, cents: 4500, kept }, payment);
      expect(html).toContain("R$ 45<");
      expect(html).toContain("Descontamos do valor pago: frete da entrega, R$ 18,90; frete da volta, R$ 20.");
    }
  });

  test("nothing taken, nothing paid", () => {
    expect(page({ state: "done", cents: 6500, kept: none }, "outside")).not.toContain("Descontamos");
    expect(page(null, null)).toContain("Nada foi cobrado neste pedido.");
  });
});
