import { matchRoutes } from "react-router";

const panel = [{ path: "/admin/*" }];
const account = [{ path: "/conta/*" }];

/**
 * Whether the router opens the team panel at this address. It asks the router's own matcher,
 * which also takes `/Admin` and `/%61dmin`: a plain comparison would leave those unprotected.
 */
export const isPanel = (path: string) => matchRoutes(panel, path) !== null;

/** Whether passwords are typed at this address: the panel, or the account of a customer. */
export const asksPassword = (path: string) => isPanel(path) || matchRoutes(account, path) !== null;
