import type { CatalogProduct } from "@romantize/core";
import { type FormEvent, useRef, useState } from "react";
import { Form, Link } from "react-router";
import { SidePanel, useSidePanel } from "../site/side-panel";
import { chosenIn, countFilters, type filterGroups, filterCandles, withoutFilters } from "./listing";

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
  const form = useRef<HTMLFormElement>(null);
  const count = filterCandles(candles, draft).length;
  const read = (event: FormEvent<HTMLFormElement>) => {
    const entries = [...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)]);
    setDraft(new URLSearchParams(entries));
  };
  // Choices not applied yet are not in the address, so the link alone would leave them ticked.
  const clear = () => {
    form.current?.reset();
    setDraft(search);
    close();
  };
  return (
    <Form ref={form} className="filters" method="get" onChange={read} onSubmit={close}>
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
                defaultChecked={chosenIn(search, name).includes(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="filter-actions">
        <Link className="button button-line" to={withoutFilters(search)} onClick={clear}>
          Limpar
        </Link>
        <button type="submit" className="button">
          {count === 0 ? "Nenhuma vela" : count === 1 ? "Ver 1 vela" : `Ver ${count} velas`}
        </button>
      </div>
    </Form>
  );
}
