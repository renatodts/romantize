import type { Catalog } from "@romantize/core";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { SiteCatalog } from "../site/catalog-reader";
import { HelpPage } from "./help-page";
import { ShippingPage } from "./shipping-page";
import { TermsPage } from "./terms-page";

const states = {
  off: { selling: false, open: false },
  paused: { selling: false, open: true },
  selling: { selling: true, open: true },
};

/** The text of a page, as people read it. */
function read(Page: FunctionComponent<{ site: SiteCatalog }>, state: keyof typeof states) {
  const store: Catalog["store"] = {
    legalName: "", cnpj: "", address: "", email: "loja@romantize.test", whatsapp: "5548936182576", test: false, pickupDays: null, cards: null, accounts: false,
    ...states[state],
  };
  const site: SiteCatalog = { products: [], collections: [], banners: {}, store, state: "fresh" };
  return renderToStaticMarkup(createElement(Page, { site })).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
}

describe("while sales are paused", () => {
  test("the terms say so, and how who already bought cancels", () => {
    const text = read(TermsPage, "paused");
    expect(text).toContain("As compras pelo site estão pausadas.");
    expect(text).toContain("peça o cancelamento na mesma página");
    expect(text).not.toContain("ainda não recebe pagamentos");
    expect(text).not.toContain("Você pode comprar pelo site");
  });

  test("shipping and help keep what who already bought needs", () => {
    const shipping = read(ShippingPage, "paused");
    expect(shipping).toContain("As compras pelo site estão pausadas.");
    expect(shipping).toContain("O pedido fica em cancelamento");
    expect(shipping).toContain("Mande o seu CEP");
    const help = read(HelpPage, "paused");
    expect(help).toContain("Posso cancelar?");
    expect(help).toContain("Onde está o meu pedido?");
    expect(help).toContain("Pedir no WhatsApp");
  });
});

test("a site without a store, and one that sells, say what they said", () => {
  expect(read(TermsPage, "off")).toContain("O site ainda não recebe pagamentos.");
  expect(read(ShippingPage, "off")).not.toContain("em cancelamento");
  expect(read(HelpPage, "off")).not.toContain("Posso cancelar?");
  expect(read(TermsPage, "selling")).toContain("Você pode comprar pelo site ou pelo WhatsApp.");
  for (const page of [TermsPage, ShippingPage, HelpPage]) {
    for (const state of ["off", "selling"] as const) expect(read(page, state)).not.toContain("pausadas");
  }
});
