import type { PanelBanner } from "@romantize/core";
import { api } from "../../features/admin/api";
import { BannerPage } from "../../features/admin/banner-page";
import { LoadError, load } from "../../features/admin/load";
import type { Route } from "./+types/banner";

export const clientLoader = ({ params }: Route.ClientLoaderArgs) =>
  load(() => api.get<PanelBanner>(`/admin/banners/${encodeURIComponent(params.place)}`));
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  return <BannerPage key={loaderData.place} banner={loaderData} />;
}
