import type { PanelBanner, PanelCollection } from "@romantize/core";
import { api } from "../../features/admin/api";
import { LoadError, load } from "../../features/admin/load";
import { ShowcasePage } from "../../features/admin/showcase-page";
import type { Route } from "./+types/showcase";

export const clientLoader = () =>
  load(async () => {
    const [collections, banners] = await Promise.all([
      api.get<PanelCollection[]>("/admin/collections"),
      api.get<PanelBanner[]>("/admin/banners"),
    ]);
    return { collections, banners };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <ShowcasePage {...loaderData} />;
}
