import type { PanelCollection, PanelProduct } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { StockPage } from "../../features/admin/stock-page";
import type { Route } from "./+types/stock";

export const clientLoader = () =>
  load(async () => {
    const [products, collections] = await Promise.all([
      api.get<PanelProduct[]>("/admin/stock"),
      api.get<PanelCollection[]>("/admin/collections"),
    ]);
    return { products, collections };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <StockPage {...loaderData} />;
}
