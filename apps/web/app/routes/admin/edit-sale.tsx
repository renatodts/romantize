import type { SaleFormStart } from "@romantize/core";
import { api } from "../../features/admin/api";
import { load } from "../../features/admin/load";
import { DialogError } from "../../features/admin/purchase-error";
import { SaleFormDialog } from "../../features/admin/sale-form";
import type { Route } from "./+types/edit-sale";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<SaleFormStart>(`/admin/sales/form?${new URLSearchParams({ sale: params.id })}`));
export { DialogError as ErrorBoundary };

export default function Page({ loaderData, params }: Route.ComponentProps) {
  return <SaleFormDialog key={params.id} start={loaderData} sale={params.id} />;
}
