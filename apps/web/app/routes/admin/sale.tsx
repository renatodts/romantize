import type { TeamSaleDetail } from "@romantize/core";
import { redirect } from "react-router";
import { api } from "../../features/admin/api";
import { load } from "../../features/admin/load";
import { DialogError } from "../../features/admin/purchase-error";
import { SaleDialog } from "../../features/admin/sale-dialog";
import type { Route } from "./+types/sale";

export const clientLoader = ({ params, request }: Route.ClientLoaderArgs) =>
  load(async () => {
    const found = await api.get<TeamSaleDetail>(`/admin/sales/${encodeURIComponent(params.id)}`);
    // The order is what goes on from there.
    if (found.card.order) throw redirect(`/admin/pedidos/${found.card.order}${new URL(request.url).search}`);
    return found;
  });
export { DialogError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <SaleDialog key={loaderData.card.id} found={loaderData} />;
}
