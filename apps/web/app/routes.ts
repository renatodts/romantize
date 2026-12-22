import { index, layout, route, type RouteConfig } from "@react-router/dev/routes";

// The /natal-2026/ addresses are printed as QR codes on the packaging. Never change them.
export default [
  index("routes/home.tsx"),
  route("velas", "routes/candles.tsx"),
  route("velas/:slug", "routes/candle.tsx"),
  route("colecoes/:slug", "routes/collection.tsx"),
  route("busca", "routes/search.tsx"),
  route("sacola", "routes/bag.tsx"),
  route("checkout", "routes/checkout.tsx"),
  route("pedidos/:number", "routes/order.tsx"),
  route("conta", "routes/account/root.tsx", [
    index("routes/account/orders.tsx"),
    route("entrar", "routes/account/sign-in.tsx"),
    route("criar", "routes/account/sign-up.tsx"),
  ]),
  route("nossa-historia", "routes/story.tsx"),
  route("como-acender", "routes/lighting.tsx"),
  route("ajuda", "routes/help.tsx"),
  route("envio-e-trocas", "routes/shipping.tsx"),
  route("privacidade", "routes/privacy.tsx"),
  route("termos", "routes/terms.tsx"),
  route("natal-2026/belem", "routes/natal-2026-belem.tsx"),
  route("natal-2026/grande-alegria", "routes/natal-2026-grande-alegria.tsx"),
  route("natal-2026/tesouros", "routes/natal-2026-tesouros.tsx"),
  route("admin", "routes/admin/root.tsx", [
    route("entrar", "routes/admin/sign-in.tsx"),
    route("convite", "routes/admin/invite.tsx"),
    route("duas-etapas", "routes/admin/second-step.tsx"),
    layout("routes/admin/shell.tsx", [
      index("routes/admin/overview.tsx"),
      route("produtos", "routes/admin/products.tsx"),
      route("produtos/:id", "routes/admin/product.tsx"),
      route("vitrine", "routes/admin/showcase.tsx"),
      route("vitrine/colecoes/:id", "routes/admin/collection.tsx"),
      route("vitrine/banners/:place", "routes/admin/banner.tsx"),
      route("estoque", "routes/admin/stock.tsx"),
      route("envio", "routes/admin/shipping.tsx"),
      route("empresa", "routes/admin/company.tsx"),
    ]),
  ]),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
