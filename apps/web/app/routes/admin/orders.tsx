import { boardFilters, listFilters } from "@romantize/core";
import { LoadError, load } from "../../features/admin/load";
import { PurchasesPage } from "../../features/admin/purchases-page";
import { readShown } from "../../features/admin/use-purchases";
import type { Route } from "./+types/orders";

export const clientLoader = ({ request }: Route.ClientLoaderArgs) =>
  load(async () => {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() ?? "";
    const asked = searchParams.get("show");
    const onBoard = boardFilters.find((filter) => filter === asked);
    const show = onBoard ?? listFilters.find((filter) => filter === asked) ?? "all";
    // A search, and what only the list can show, are never on the board.
    const view = q || searchParams.get("view") === "list" || (asked && !onBoard && show !== "all") ? "list" : "board";
    const query = new URLSearchParams(view === "list" ? { show, q } : { show });
    return { query, show, q, first: await readShown(view, query) };
  });
export { LoadError as ErrorBoundary };

export default function Page({ loaderData }: Route.ComponentProps) {
  const { first, query } = loaderData;
  return <PurchasesPage key={`${first.view} ${query}`} {...loaderData} />;
}
