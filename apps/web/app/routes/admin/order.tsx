import type { TeamOrder } from "@romantize/core";
import { api } from "../../features/admin/api";
import { load } from "../../features/admin/load";
import { OrderDialog } from "../../features/admin/order-dialog";
import { DialogError } from "../../features/admin/purchase-error";
import type { Route } from "./+types/order";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<TeamOrder>(`/admin/orders/${encodeURIComponent(params.number)}`));
export { DialogError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <OrderDialog key={loaderData.order.number} found={loaderData} />;
}
