import type { SaleFormStart } from "@romantize/core";
import { api } from "../../features/admin/api";
import { load } from "../../features/admin/load";
import { DialogError } from "../../features/admin/purchase-error";
import { SaleFormDialog } from "../../features/admin/sale-form";
import type { Route } from "./+types/new-sale";

/** The form of a new sale, or of one that the CRM refused, whose id is in the address. */
export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<SaleFormStart>(`/admin/sales/form?${new URLSearchParams(params.id ? { request: params.id } : {})}`));
export { DialogError as ErrorBoundary };

export default function Page({ loaderData, params }: Route.ComponentProps) {
  return <SaleFormDialog key={params.id ?? "new"} start={loaderData} request={params.id} />;
}
