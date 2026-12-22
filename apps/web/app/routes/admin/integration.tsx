import type { IntegrationStatus, TeamContacts } from "@romantize/core";
import { api } from "../../features/admin/api";
import { IntegrationPage } from "../../features/admin/integration-page";
import { LoadError, load } from "../../features/admin/load";
import type { Route } from "./+types/integration";

export const clientLoader = ({ request }: Route.ClientLoaderArgs) =>
  load(async () => {
    const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
    const [first, contacts] = await Promise.all([
      api.get<IntegrationStatus>("/admin/integration"),
      api.get<TeamContacts>(`/admin/contacts?${new URLSearchParams({ q })}`),
    ]);
    return { first, contacts, q };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <IntegrationPage {...loaderData} />;
}
