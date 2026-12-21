import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, useMatches } from "react-router";
import { GoogleTag } from "./components/google-tag";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="UTF-8" />
        <Meta />
        <GoogleTag />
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
