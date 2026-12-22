import { Outlet } from "react-router";
import styles from "../../features/admin/admin.css?url";
import { LoadError } from "../../features/admin/load";
import { Toaster } from "../../features/admin/ui/sonner";

export const meta = () => [
  { name: "viewport", content: "width=device-width, initial-scale=1.0" },
  { title: "Painel · Romantize" },
  { name: "robots", content: "noindex, nofollow" },
];

export const links = () => [
  { rel: "icon", href: "/assets/favicon.svg", type: "image/svg+xml" },
  { rel: "stylesheet", href: styles },
];

export { LoadError as ErrorBoundary };

export default function Route() {
  return (
    <>
      <Outlet />
      {/* What it offers can be used while a dialog is open. */}
      <Toaster position="top-center" className="pointer-events-auto" />
    </>
  );
}
