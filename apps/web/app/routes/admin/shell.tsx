import { Outlet } from "react-router";
import { api } from "../../features/admin/api";
import { LoadError, load, Loading } from "../../features/admin/load";
import { Shell } from "../../features/admin/shell";
import type { Route } from "./+types/shell";

export const clientLoader = () => load(() => api.get<{ name: string; email: string }>("/admin/me"));
export { LoadError as ErrorBoundary, Loading as HydrateFallback };

export default function Page({ loaderData }: Route.ComponentProps) {
  return (
    <Shell member={loaderData}>
      <Outlet />
    </Shell>
  );
}
