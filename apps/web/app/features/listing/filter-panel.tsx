import type { CatalogProduct } from "@romantize/core";
import { type FormEvent, useState } from "react";
import { Form, Link } from "react-router";
import { SidePanel, useSidePanel } from "../site/side-panel";
import { countFilters, type filterGroups, filterCandles, withoutFilters } from "./listing";

interface FilterPanelProps {
  candles: CatalogProduct[];
  groups: ReturnType<typeof filterGroups>;
  search: URLSearchParams;
}

export function FilterPanel({ candles, groups, search }: FilterPanelProps) {
  const panel = useSidePanel();
  const active = countFilters(search);
  return (
    <>
      <button type="button" onClick={panel.open}>
        Filtros{active > 0 && ` (${active})`}
      </button>
      <SidePanel panel={panel} title="Filtros">
        {/* A new address starts the form again, with the choices it carries. */}
        <FilterForm key={String(search)} candles={candles} groups={groups} search={search} close={panel.close} />
      </SidePanel>
    </>
  );
}

function FilterForm({ candles, groups, search, close }: FilterPanelProps & { close: () => void }) {
  const [draft, setDraft] = useState(search);
  const count = filterCandles(candles, draft).length;
  const read = (event: FormEvent<HTMLFormElement>) => {
    const entries = [...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)]);
    setDraft(new URLSearchParams(entries));
  };
  return (
    <Form className="filters" method="get" onChange={read} onSubmit={close}>
      {["vista", "ordem"].map((name) => {
        const value = search.get(name);
        return value && <input key={name} type="hidden" name={name} value={value} />;
      })}
      {groups.map(({ name, label, options }) => (
        <fieldset key={name}>
          <legend>{label}</legend>
          {options.map((option) => (
            <label key={option.value}>
              <input
                type="checkbox"
                name={name}
                value={option.value}
                defaultChecked={search.getAll(name).includes(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="filter-actions">
        <Link className="button button-line" to={withoutFilters(search)} onClick={close}>
          Limpar
        </Link>
        <button type="submit" className="button">
          {count === 0 ? "Nenhuma vela" : count === 1 ? "Ver 1 vela" : `Ver ${count} velas`}
        </button>
      </div>
    </Form>
  );
}
