import type { PanelCollection, PanelProduct } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { ProductsPage } from "../../features/admin/products-page";
import type { Route } from "./+types/products";

export const clientLoader = () =>
  load(async () => {
    const [products, collections] = await Promise.all([
      api.get<PanelProduct[]>("/admin/products"),
      api.get<PanelCollection[]>("/admin/collections"),
    ]);
    return { products, collections };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ProductsPage {...loaderData} />;
}
