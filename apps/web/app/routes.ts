import { route, type RouteConfig } from "@react-router/dev/routes";

// The /natal-2026/ addresses are printed as QR codes on the packaging. Never change them.
export default [
  route("natal-2026/belem", "routes/natal-2026-belem.tsx"),
  route("natal-2026/grande-alegria", "routes/natal-2026-grande-alegria.tsx"),
  route("natal-2026/tesouros", "routes/natal-2026-tesouros.tsx"),
] satisfies RouteConfig;
