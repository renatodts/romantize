import type { TeamOrders } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { OrdersPage } from "../../features/admin/orders-page";
import type { Route } from "./+types/orders";

export const clientLoader = ({ request }: Route.ClientLoaderArgs) =>
  load(async () => {
    const { searchParams } = new URL(request.url);
    const [show, q] = [searchParams.get("show") ?? "todo", searchParams.get("q")?.trim() ?? ""];
    return { show, q, first: await api.get<TeamOrders>(`/admin/orders?${new URLSearchParams({ show, q })}`) };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  const { show, q } = loaderData;
  return <OrdersPage key={`${show} ${q}`} {...loaderData} />;
}
