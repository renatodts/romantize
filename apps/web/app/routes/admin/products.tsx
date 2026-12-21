import type { PanelProduct } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { ProductsPage } from "../../features/admin/products-page";
import type { Route } from "./+types/products";

export const clientLoader = () => load(() => api.get<PanelProduct[]>("/admin/products"));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ProductsPage products={loaderData} />;
}
