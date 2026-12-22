import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { failure } from "../failure.ts";
import { jsonBody, onlyAt } from "../staff/routes.ts";
import { limited } from "../store/limits.ts";
import { addAddress, changeAddress, removeAddress } from "./addresses.ts";
import { type Accounts, type Customer, customerOf, enter, leave } from "./auth.ts";
import { changeDetails, changePassword, eraseAccount, readAccount, signUp } from "./customers.ts";
import { askConfirmation, confirmEmail, resetPassword, sendRecovery } from "./links.ts";
import { listOrders } from "./orders.ts";
import { AccountRefusal, accountStatuses } from "./refusal.ts";

export type { Accounts } from "./auth.ts";

const minute = 60_000;

/** The routes of the customer's account, for `/api`. Null leaves only their addresses, which say that they are off. */
export function accountRoutes(accounts: Accounts | null) {
  const routes = new Hono();
  const paths = ["/account", "/account/*"];
  if (!accounts) {
    for (const path of paths) routes.all(path, (c) => c.json(failure("accounts_off"), 503));
    return routes;
  }

  for (const path of paths) {
    routes.use(path, onlyAt(accounts.siteUrl));
    routes.use(path, bodyLimit({ maxSize: 10_000, onError: (c) => c.json(failure("too_large"), 413) }));
  }
  const signUps = limited({ windowMs: 60 * minute, each: 10, all: 200, forgives: true });
  // Of a password, wherever it is asked for.
  const guesses = limited({ windowMs: 15 * minute, each: 20, all: 1000 });
  const recoveries = limited({ windowMs: 60 * minute, each: 10, all: 200, forgives: true });
  const uses = limited({ windowMs: minute, each: 60, all: 1200 });

  /** For whoever is signed in. */
  const asCustomer = (c: Context, work: (customer: Customer) => Promise<object>) =>
    answer(c, async () => {
      const customer = await customerOf(accounts, c);
      if (!customer) throw new AccountRefusal("signed_out");
      return work(customer);
    });

  /** Changes something in the account that is signed in, and answers with all of it. */
  const change = (c: Context, work: (id: string) => Promise<void>) =>
    asCustomer(c, async ({ id }) => {
      await work(id);
      return readAccount(accounts, id);
    });
  const { database } = accounts;

  routes.post("/account/sign-up", signUps, async (c) => {
    const body = await jsonBody(c);
    return answer(
      c,
      async () => {
        const { email, password } = await signUp(accounts, body);
        await enter(accounts, c, email, password);
        return {};
      },
      201,
    );
  });
  routes.post("/account/sign-in", guesses, async (c) => {
    const { email, password } = await jsonBody(c);
    return answer(c, async () => {
      const typed = typeof email === "string" && typeof password === "string";
      if (!typed || !(await enter(accounts, c, email.trim(), password))) throw new AccountRefusal("wrong_login");
      return {};
    });
  });
  routes.post("/account/sign-out", uses, async (c) => {
    await leave(accounts, c);
    return c.json({});
  });

  routes.post("/account/confirmation", uses, (c) =>
    asCustomer(c, async (customer) => {
      await askConfirmation(accounts, customer);
      return {};
    }),
  );
  routes.post("/account/confirm", uses, async (c) => {
    const { token } = await jsonBody(c);
    return change(c, (id) => confirmEmail(database, id, token));
  });
  routes.post("/account/recovery", recoveries, async (c) => {
    const { email } = await jsonBody(c);
    return answer(c, async () => {
      await sendRecovery(accounts, email);
      return { test: accounts.test };
    });
  });
  routes.post("/account/reset", guesses, async (c) => {
    const body = await jsonBody(c);
    return answer(c, async () => {
      const { email, password } = await resetPassword(accounts, body);
      await enter(accounts, c, email, password);
      return {};
    });
  });

  routes.put("/account/details", uses, async (c) => {
    const body = await jsonBody(c);
    return change(c, (id) => changeDetails(database, id, body));
  });
  routes.post("/account/password", guesses, async (c) => {
    const body = await jsonBody(c);
    return change(c, (id) => changePassword(accounts, c, id, body));
  });
  routes.post("/account/delete", guesses, async (c) => {
    const body = await jsonBody(c);
    return asCustomer(c, async ({ id }) => {
      await eraseAccount(accounts, c, id, body);
      return {};
    });
  });
  routes.post("/account/addresses", uses, async (c) => {
    const body = await jsonBody(c);
    return change(c, (id) => addAddress(database, id, body));
  });
  routes.put("/account/addresses/:id", uses, async (c) => {
    const body = await jsonBody(c);
    return change(c, (id) => changeAddress(database, id, c.req.param("id"), body));
  });
  routes.delete("/account/addresses/:id", uses, (c) =>
    change(c, (id) => removeAddress(database, id, c.req.param("id"))),
  );

  routes.get("/account", uses, (c) =>
    answer(c, async () => {
      const customer = await customerOf(accounts, c);
      return customer && readAccount(accounts, customer.id);
    }),
  );
  routes.get("/account/orders", uses, (c) =>
    asCustomer(c, (customer) => listOrders(accounts.database, customer, c.req.query("before"))),
  );
  return routes;
}

async function answer(c: Context, work: () => Promise<object | null>, status: 200 | 201 = 200) {
  try {
    return c.json(await work(), status);
  } catch (error) {
    if (!(error instanceof AccountRefusal)) throw error;
    return c.json(failure(error.problem, error.fields && { fields: error.fields }), accountStatuses[error.problem]);
  }
}
