import type { PanelSettings } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { ShippingPage } from "../../features/admin/shipping-page";
import type { Route } from "./+types/shipping";

export const clientLoader = () => load(() => api.get<PanelSettings>("/admin/settings"));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ShippingPage settings={loaderData} />;
}
