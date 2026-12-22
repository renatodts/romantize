import { boardFilters, type ListFilter, listFilters } from "@romantize/core";
import { List, ListFilter as FilterIcon, Menu, Plus, Search, SquareKanban, TriangleAlert } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { BoardColumns, BoardTabs } from "./board";
import { filterNames } from "./card-words";
import { PurchaseList } from "./purchase-list";
import { SaveError, useSave } from "./save";
import { Button } from "./ui/button";
import { cn } from "./ui/cn";
import { Input } from "./ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "./ui/sheet";
import { useSidebar } from "./ui/sidebar";
import type { BoardTools, OpenedBy } from "./use-dialog";
import { joined, readAfter, type Shown, usePurchases } from "./use-purchases";

export type View = Shown["view"];

interface PurchasesProps {
  first: Shown;
  query: URLSearchParams;
  show: ListFilter;
  q: string;
}

/** The address of a view, with only what is not the usual. */
function pageOf(view: View, show: ListFilter, q = "") {
  const query = new URLSearchParams();
  if (view === "list") query.set("view", view);
  if (show !== "all") query.set("show", show);
  if (q) query.set("q", q);
  return `/admin/pedidos${query.size ? `?${query}` : ""}`;
}

/** The orders and the sales, in columns or in a list, with the dialog of one of them over that. */
export function PurchasesPage({ first, query, show, q }: PurchasesProps) {
  const { shown, setShown, refresh, tick, now } = usePurchases(first, query);
  const [searching, setSearching] = useState(q !== "");
  const { save, saving, error } = useSave();
  const { toggleSidebar } = useSidebar();
  const { view } = first;
  const tools: BoardTools = { refresh, tick, now };

  async function more() {
    if (shown.view !== "list") return;
    const last = shown.list.cards.at(-1)?.id ?? "";
    const next = await save(() => readAfter(query, last));
    if (next) setShown((before) => (before.view === "list" ? { view: "list", list: joined(before.list, next) } : before));
  }

  const { asks } = shown.view === "board" ? shown.board : shown.list;
  const { search } = useLocation();
  const problems = shown.view === "board" ? shown.board.problems : null;
  const filters = view === "board" ? boardFilters : listFilters;
  const boardShow = boardFilters.find((filter) => filter === show) ?? "all";
  const views: [View, string, ReactNode, string][] = [
    ["board", "Quadro", <SquareKanban key="board" />, pageOf("board", boardShow)],
    ["list", "Lista", <List key="list" />, pageOf("list", show)],
  ];
  const chips = (close?: () => void) =>
    filters.map((filter) => {
      const isBad = filter === "problem" && Boolean(problems);
      return (
        <Link
          key={filter}
          to={pageOf(view, filter)}
          onClick={close}
          aria-current={filter === show && !q ? "page" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-full border bg-card px-[13px] py-[5px] text-sm whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-[18px]",
            isBad && "border-destructive font-semibold text-destructive",
            filter === show && !q && (isBad ? "bg-destructive text-white" : "border-primary bg-primary text-primary-foreground"),
          )}
        >
          {isBad && <TriangleAlert aria-hidden="true" />}
          {filterNames[filter]}
          {isBad && ` ${problems}`}
        </Link>
      );
    });

  return (
    <main className="flex min-h-svh min-w-0 flex-col lg:h-svh lg:gap-3.5 lg:px-5 lg:pt-5">
      <header className={cn("flex items-center gap-1 border-b px-2 py-[15px] lg:gap-3 lg:border-0 lg:p-0", asks && "max-lg:pr-4")}>
        <Button variant="ghost" size="icon" className="size-10 md:hidden" aria-label="Abrir o menu" onClick={toggleSidebar}>
          <Menu className="size-[18px]" />
        </Button>
        <h1 className="mr-auto text-lg font-semibold max-lg:pl-2 lg:text-[26px] lg:tracking-tight">Pedidos</h1>
        <SearchBox q={q} show={show} className="w-[250px] max-lg:hidden" />
        <Button
          variant="ghost"
          size="icon"
          className="size-10 lg:hidden"
          aria-label="Buscar"
          aria-expanded={searching}
          onClick={() => setSearching(!searching)}
        >
          <Search className="size-[18px]" />
        </Button>
        <FilterSheet views={views} view={view} isOn={show !== "all"}>
          {chips}
        </FilterSheet>
        <nav aria-label="Como ver" className="flex overflow-hidden rounded-lg border bg-card max-lg:hidden">
          {views.map(([one, name, icon, to]) => (
            <Link
              key={one}
              to={to}
              aria-current={one === view ? "page" : undefined}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 text-[15px] outline-none focus-visible:bg-accent [&_svg]:size-[18px]",
                one === view && "bg-primary text-primary-foreground focus-visible:bg-primary/90",
              )}
            >
              {icon}
              {name}
            </Link>
          ))}
        </nav>
        {asks && (
          <Button asChild className="h-10 gap-[7px] text-sm tracking-[-0.01em] max-lg:ml-1 max-lg:size-10 lg:h-[38px] lg:px-3!">
            <Link to={{ pathname: "/admin/pedidos/novo", search }} state={{ fromBoard: true } satisfies OpenedBy} preventScrollReset aria-label="Novo pedido">
              <Plus className="size-[18px]" />
              <span className="max-lg:hidden">Novo pedido</span>
            </Link>
          </Button>
        )}
      </header>
      {searching && <SearchBox q={q} show={show} className="border-b px-4 py-2.5 lg:hidden" autoFocus={!q} />}
      <nav aria-label="Quais pedidos" className="flex flex-wrap gap-2 max-lg:hidden">
        {chips()}
      </nav>
      {(show !== "all" || q) && (
        <p className={cn("flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground max-lg:px-4 max-lg:pt-3", !q && "lg:hidden")}>
          {q ? `Com “${q}”, em qualquer situação.` : `Só: ${filterNames[show].toLowerCase()}.`}
          <Link to={pageOf(view, "all")} className="text-foreground underline underline-offset-4">
            Ver todos
          </Link>
        </p>
      )}
      {shown.view === "board" ? (
        <>
          <BoardColumns board={shown.board} now={now} onDone={refresh} />
          <BoardTabs board={shown.board} now={now} onDone={refresh} />
        </>
      ) : (
        <div className="grid content-start gap-3 max-lg:p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-5">
          <PurchaseList
            list={shown.list}
            now={now}
            empty={q ? "Nenhum pedido e nenhuma venda têm este texto." : "Nada aqui agora."}
            loading={saving}
            onMore={() => void more()}
            onDone={refresh}
          />
          <SaveError error={error} />
        </div>
      )}
      <Outlet context={tools} />
    </main>
  );
}

function SearchBox({ q, show, className, autoFocus }: { q: string; show: ListFilter; className?: string; autoFocus?: boolean }) {
  const navigate = useNavigate();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    if (text !== q) void navigate(pageOf("list", show, text));
  }
  return (
    <search className={className}>
      <form onSubmit={search} className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          autoFocus={autoFocus}
          name="q"
          type="search"
          enterKeyHint="search"
          defaultValue={q}
          aria-label="Buscar por número, nome, email ou WhatsApp"
          placeholder="Número, nome ou email"
          className="h-[38px] bg-card pl-9 text-[15px]!"
        />
      </form>
    </search>
  );
}

interface FilterSheetProps {
  views: [View, string, ReactNode, string][];
  view: View;
  isOn: boolean;
  children: (close: () => void) => ReactNode;
}

function FilterSheet({ views, view, isOn, children }: FilterSheetProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant={isOn ? "secondary" : "ghost"} size="icon" className="size-10 lg:hidden" aria-label="Filtrar">
          <FilterIcon className="size-[18px]" />
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="gap-4 rounded-t-[20px] px-4 pt-5 pb-8">
        <SheetTitle className="text-[17px]">O que mostrar</SheetTitle>
        <SheetDescription className="sr-only">Quadro ou lista, e quais pedidos.</SheetDescription>
        <div className="flex gap-2">
          {views.map(([one, name, icon, to]) => (
            <Button key={one} asChild variant={one === view ? "default" : "outline"} className="h-11 flex-1">
              <Link to={to} onClick={close} aria-current={one === view ? "page" : undefined}>
                {icon}
                {name}
              </Link>
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 [&_a]:py-2">{children(close)}</div>
      </SheetContent>
    </Sheet>
  );
}
