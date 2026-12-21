import { type ErrorInfo, startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import { SilentBoundary } from "./components/silent-boundary";
import { isPanel } from "../server/panel-path";

// The server already sent the whole page. If React fails on it, for example in a browser that
// lacks something it needs, the visitor gets that page back instead of an error screen.
const page = document.documentElement.cloneNode(true);
const address = location.pathname + location.search;

startTransition(() => {
  const root = hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter />
    </StrictMode>,
    {
      onUncaughtError: (error) => restorePage(error),
      onCaughtError(error, { errorBoundary }: ErrorInfo & { errorBoundary?: unknown }) {
        if (errorBoundary instanceof SilentBoundary) console.error(error);
        else restorePage(error);
      },
    },
  );

  let restored = false;
  function restorePage(error: unknown) {
    console.error(error);
    // The panel is empty until React runs, so there is no page to go back to.
    if (isPanel(location.pathname)) return;
    if (restored) return;
    restored = true;
    // A list changes its address without loading again, and that page is of the first one.
    if (location.pathname + location.search !== address) {
      location.reload();
      return;
    }
    // React is still finishing the render that failed.
    queueMicrotask(() => {
      root.unmount();
      document.documentElement?.remove();
      document.append(page);
    });
  }
});
