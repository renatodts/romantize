import { type AccountOrder, type AccountOrders, formatPrice } from "@romantize/core";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "../../components/api";
import { AccountPage } from "./account-page";
import { UnconfirmedNotice } from "./email-pages";
import { dayOf, statusText } from "./words";

export function OrdersPage() {
  return (
    <AccountPage title="Seus pedidos">
      {(account) => (
        <>
          {!account.confirmed && <UnconfirmedNotice account={account} />}
          <Orders />
        </>
      )}
    </AccountPage>
  );
}

function Orders() {
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [state, setState] = useState<"loading" | "failed" | "more" | "all">("loading");

  const read = useCallback(async (before?: number) => {
    setState("loading");
    try {
      const page = await api.get<AccountOrders>(`/account/orders${before ? `?before=${before}` : ""}`);
      setOrders((current) => (before ? [...current, ...page.orders] : page.orders));
      setState(page.more ? "more" : "all");
    } catch (error) {
      if (error instanceof ApiError && error.code === "signed_out") window.location.replace("/conta/entrar");
      setState("failed");
    }
  }, []);
  useEffect(() => void read(), [read]);
  const last = orders.at(-1)?.number;

  return (
    <section aria-label="Pedidos" aria-busy={state === "loading"}>
      <ul className="account-orders">
        {orders.map((order) => (
          <li key={order.number}>
            <a href={`/pedidos/${order.number}#${order.key}`}>
              <strong>Pedido {order.number}</strong>
              <span>{dayOf(order.createdAt)}</span>
              <span className="account-candles">
                {order.items.map(({ name, size, quantity }) => `${quantity} × ${name}, ${size}`).join("; ")}
              </span>
              <span>{statusText[order.status]}</span>
              <span>{formatPrice(order.totalCents)}</span>
            </a>
          </li>
        ))}
      </ul>
      {state === "loading" && <p role="status">Buscando os pedidos…</p>}
      {state === "failed" && (
        <div role="alert">
          <p>Os pedidos não carregaram.</p>
          <button type="button" className="text-link" onClick={() => read(last)}>
            Tentar de novo
          </button>
        </div>
      )}
      {state === "more" && (
        <button type="button" className="button button-line" onClick={() => read(last)}>
          Ver mais
        </button>
      )}
      {state === "all" && orders.length === 0 && (
        <>
          <p>Você ainda não tem pedidos nesta conta.</p>
          <a className="button" href="/velas">
            Ver as velas
          </a>
        </>
      )}
    </section>
  );
}
