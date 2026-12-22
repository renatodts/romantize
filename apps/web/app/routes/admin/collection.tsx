import type { PanelCollection } from "@romantize/core";
import { api } from "../../features/admin/api";
import { CollectionPage } from "../../features/admin/collection-page";
import { LoadError, load } from "../../features/admin/load";
import type { Route } from "./+types/collection";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<PanelCollection>(`/admin/collections/${encodeURIComponent(params.id)}`));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <CollectionPage key={loaderData.id} collection={loaderData} />;
}
