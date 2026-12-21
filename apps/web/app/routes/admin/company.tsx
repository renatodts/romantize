import type { PanelSettings } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { CompanyPage } from "../../features/admin/company-page";
import type { Route } from "./+types/company";

export const clientLoader = () => load(() => api.get<PanelSettings>("/admin/settings"));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <CompanyPage settings={loaderData} />;
}
