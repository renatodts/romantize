import type { Overview } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { OverviewPage } from "../../features/admin/overview";
import type { Route } from "./+types/overview";

export const clientLoader = () => load(() => api.get<Overview>("/admin/overview"));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <OverviewPage {...loaderData} />;
}
