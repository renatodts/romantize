import { matchRoutes } from "react-router";

const panel = [{ path: "/admin/*" }];

/**
 * Whether the router opens the team panel at this address. It asks the router's own matcher,
 * which also takes `/Admin` and `/%61dmin`: a plain comparison would leave those unprotected.
 */
export const isPanel = (path: string) => matchRoutes(panel, path) !== null;
