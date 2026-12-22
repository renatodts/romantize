import type { CatalogProduct } from "@romantize/core";

/** `Cereja & Avelã` as `cereja-avela`, for the address. */
export function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export interface FilterOption {
  value: string;
  label: string;
}

/** The groups of filters, each with how it reads its values from a candle. */
const groups: { name: string; label: string; read: (candle: CatalogProduct) => FilterOption[] }[] = [
  { name: "aroma", label: "Aroma", read: ({ scent }) => (scent ? [byText(scent)] : []) },
  {
    name: "colecao",
    label: "Coleção",
    // Its address, which stays the same when the team changes its name.
    read: ({ collectionSlug, collectionName }) => [{ value: collectionSlug, label: collectionName }],
  },
  { name: "tamanho", label: "Tamanho", read: ({ sizes }) => sizes.map(({ label }) => byText(label)) },
];

const byText = (label: string): FilterOption => ({ value: slugify(label), label });

/** Values shared before the ones above, by group. */
const olderValues: Record<string, string> = { "colecao natal": "natal-2026" };

/** What the address asks of a group. */
export const chosenIn = (search: URLSearchParams, group: string) =>
  search.getAll(group).map((value) => olderValues[`${group} ${value}`] ?? value);

const byNumber = new Intl.Collator("pt-BR", { numeric: true });

/** What can be filtered in these candles. A group with a single value would change nothing. */
export function filterGroups(candles: CatalogProduct[]) {
  return groups
    .map(({ name, label, read }) => {
      const options = new Map(candles.flatMap(read).map((option) => [option.value, option]));
      return { name, label, options: [...options.values()].sort((a, b) => byNumber.compare(a.label, b.label)) };
    })
    .filter(({ options }) => options.length > 1);
}

export function filterCandles(candles: CatalogProduct[], search: URLSearchParams) {
  return candles.filter((candle) =>
    groups.every(({ name, read }) => {
      const chosen = chosenIn(search, name);
      return chosen.length === 0 || read(candle).some(({ value }) => chosen.includes(value));
    }),
  );
}

export const countFilters = (search: URLSearchParams) =>
  groups.reduce((total, { name }) => total + search.getAll(name).length, 0);

const prices = ({ sizes }: CatalogProduct) => sizes.map(({ priceCents }) => priceCents);

/** The first one is the order the candles already have. */
export const orders: { value: string; label: string; compare?: (a: CatalogProduct, b: CatalogProduct) => number }[] = [
  { value: "", label: "Destaques" },
  {
    value: "menor-preco",
    label: "Menor preço",
    compare: (a, b) => Math.min(...prices(a)) - Math.min(...prices(b)),
  },
  {
    value: "maior-preco",
    label: "Maior preço",
    compare: (a, b) => Math.max(...prices(b)) - Math.max(...prices(a)),
  },
  { value: "nome", label: "Nome, de A a Z", compare: (a, b) => byNumber.compare(a.name, b.name) },
];

export const currentOrder = (search: URLSearchParams) =>
  orders.find(({ value }) => value === search.get("ordem"))?.value ?? "";

export function listCandles(candles: CatalogProduct[], search: URLSearchParams) {
  const compare = orders.find(({ value }) => value === currentOrder(search))?.compare;
  const found = filterCandles(candles, search);
  return compare ? found.sort(compare) : found;
}

export type View = 1 | 2 | 3;

export function currentView(search: URLSearchParams): View {
  const view = search.get("vista");
  return view === "1" ? 1 : view === "2" ? 2 : 3;
}

/** The same list with one choice changed. An empty value removes the choice. */
export function withChoice(search: URLSearchParams, name: string, value: string) {
  const next = new URLSearchParams(search);
  if (value) next.set(name, value);
  else next.delete(name);
  return `?${next}`;
}

/** A collection's page already is that choice. */
export function withoutCollection(search: URLSearchParams) {
  const next = new URLSearchParams(search);
  next.delete("colecao");
  return next;
}

export function withoutFilters(search: URLSearchParams) {
  const next = new URLSearchParams(search);
  for (const { name } of groups) next.delete(name);
  return `?${next}`;
}
