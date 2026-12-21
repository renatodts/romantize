import type { FocusEvent, KeyboardEvent } from "react";
import { Link } from "react-router";
import { currentOrder, orders, withChoice } from "./listing";

/** A plain `details`, so it opens before any script runs. */
export function OrderChoice({ search }: { search: URLSearchParams }) {
  const current = currentOrder(search);
  const leave = (event: FocusEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== "Escape") return;
    event.currentTarget.open = false;
    event.currentTarget.querySelector("summary")?.focus();
  };
  return (
    <details key={current} className="order" onBlur={leave} onKeyDown={closeOnEscape}>
      <summary>Ordenar</summary>
      <ul>
        {orders.map(({ value, label }) => (
          <li key={value}>
            <Link to={withChoice(search, "ordem", value)} aria-current={value === current ? "true" : undefined}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
