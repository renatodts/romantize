import type { TeamOrder } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { OrderPage } from "../../features/admin/order-page";
import type { Route } from "./+types/order";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<TeamOrder>(`/admin/orders/${encodeURIComponent(params.number)}`));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <OrderPage key={loaderData.order.number} found={loaderData} />;
}
