import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, useLocation, useMatches } from "react-router";
import { GoogleTag } from "./components/google-tag";
import { isPanel } from "../server/panel-path";

export function Layout({ children }: { children: ReactNode }) {
  // The team panel is not a visit, and no outside script may run beside it.
  const panel = isPanel(useLocation().pathname);
  // The readings behind the QR codes stay as they were printed for: they show no question.
  const isReading = useMatches().some(({ id }) => id.startsWith("routes/natal-2026-"));
  // The visitor's order and account are theirs alone, so nothing there is measured, whatever they answered.
  const isPrivate = useMatches().some(
    ({ id }) => id === "routes/checkout" || id === "routes/order" || id === "routes/account/root",
  );
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="UTF-8" />
        <Meta />
        {!panel && !isPrivate && <GoogleTag asksFirst={!isReading} />}
        <Links />
      </head>
      <body id={useBodyId()}>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** A route names its body element with `export const handle = { bodyId }`. */
function useBodyId() {
  const matches = useMatches();
  const handle = matches[matches.length - 1]?.handle as { bodyId?: string } | undefined;
  return handle?.bodyId;
}

export default function App() {
  return <Outlet />;
}
