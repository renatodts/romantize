import type { PanelCollection, PanelProduct } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { ProductPage } from "../../features/admin/product-page";
import type { Route } from "./+types/product";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(async () => {
    const [product, collections] = await Promise.all([
      api.get<PanelProduct>(`/admin/products/${params.id}`),
      api.get<PanelCollection[]>("/admin/collections"),
    ]);
    return { product, collections };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ProductPage key={loaderData.product.id} {...loaderData} />;
}
