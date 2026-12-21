import type { PanelProduct } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { StockPage } from "../../features/admin/stock-page";
import type { Route } from "./+types/stock";

export const clientLoader = () => load(() => api.get<PanelProduct[]>("/admin/stock"));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <StockPage products={loaderData} />;
}
