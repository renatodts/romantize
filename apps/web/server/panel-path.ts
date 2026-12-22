import { matchRoutes } from "react-router";

const panel = [{ path: "/admin/*" }];
const account = [{ path: "/conta/*" }];
const checkout = [{ path: "/checkout" }, { path: "/venda/*" }];
const order = [{ path: "/pedidos/*" }];

/**
 * Whether the router opens the team panel at this address. It asks the router's own matcher,
 * which also takes `/Admin` and `/%61dmin`: a plain comparison would leave those unprotected.
 */
export const isPanel = (path: string) => matchRoutes(panel, path) !== null;

/** Whether passwords are typed at this address: the panel, or the account of a customer. */
export const asksPassword = (path: string) => isPanel(path) || matchRoutes(account, path) !== null;

/** Whether this is the page of an order, where Mercado Pago's card form can open. */
export const isOrder = (path: string) => matchRoutes(order, path) !== null;

/** Whether customers type or see their data at this address. The bag has none, and may be measured. */
export const isPurchase = (path: string) => isOrder(path) || matchRoutes(checkout, path) !== null;
