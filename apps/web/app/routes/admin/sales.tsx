import { saleViews, type TeamSales } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { SalesPage } from "../../features/admin/sales-page";
import type { Route } from "./+types/sales";

export const clientLoader = ({ request }: Route.ClientLoaderArgs) =>
  load(async () => {
    const asked = new URL(request.url).searchParams.get("show");
    const show = saleViews.find((view) => view === asked) ?? "open";
    return { show, first: await api.get<TeamSales>(`/admin/sales?show=${show}`) };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <SalesPage key={loaderData.show} {...loaderData} />;
}
