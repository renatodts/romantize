# Development

The repository is an npm workspace. It needs Node 22.18 or later.

| Folder | What it is |
| --- | --- |
| `apps/web` | The site: React with React Router. The Natal readings are rendered to HTML at build time, the home on each visit, and React takes over in the browser |
| `apps/api` | The API: Hono. Node runs its TypeScript directly, without a build |
| `packages/core` | Types and constants that the site and the API share |

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm run dev` | Starts the site at `http://localhost:5173` |
| `npm run dev:api` | Starts the API at `http://localhost:3001`. The site's development server forwards `/api` to it |
| `npm run lint` | Checks the code and the CSS for mistakes, with Biome. The rules are in `biome.json`. The shadcn/ui components in `apps/web/app/features/admin/ui` are copied from the library and are left out |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit and API tests |
| `npm run build` | Builds the site |
| `npm run e2e` | Tests the built site in a browser. Run the build first |
| `docker compose up --build` | Runs the site, the API, and a database together at `http://localhost:8080` |

The browser tests need Chromium once: `npx playwright install chromium`.

Import `test` from `e2e/test.ts` in every browser test. It blocks the Google tag, so tests do not count as visits.

## Checks on GitHub

`.github/workflows/ci.yml` runs them:

| When | What runs |
| --- | --- |
| Every pull request, whatever branch it targets | Lint, types, unit and API tests, and the site's build |
| A push to `main`, before publishing | The same, then the browser tests and the containers. If any of them fails, nothing is published |

The browser tests and the containers do not run on a pull request, because they cost more. Before merging, run `npm run e2e`, and `docker compose up --build` if a Dockerfile or `compose.yaml` changed, so that a failure does not reach `main`.

## API

Every route is under `/api`. Errors are `{ "error": { "code": "not_found" } }`, except `/api/natal-contact`, which keeps the answer the readings already expect: `{ "ok": false }`.

The store routes are placeholders. They answer 501 and have no logic.

The API reads `DATABASE_URL`. `/api/health` and the site's `X-Version` header name the commit that is running. Without a database, `/api/health` still answers, and saving a contact answers 500. The home reads `GET /api/catalog` through the site's `API_URL` on each visit. If the API is down, it shows the last products it read for up to ten minutes, and then no products; its `X-Catalog` header says `fresh`, `kept` or `none`. Database changes are the SQL files in `apps/api/migrations`, applied in name order. The API applies the ones a database does not have yet when it starts, before it answers, and stops if one fails. While a new version starts, the old one still runs on the changed database, so a migration only adds: remove a column in a later change, once nothing reads it.

## The team panel

The panel is at `/admin` and uses `/api/admin` and `/api/auth`. Its rules live in `apps/api/src/admin` (what can be saved) and `apps/api/src/staff` (who may enter).

| Variable | Where | What it is |
| --- | --- | --- |
| `SITE_URL` | API and site | The one address where the panel opens. It must start with `https`, except on `localhost` |
| `AUTH_SECRET` | API | At least 32 random characters. Changing it signs everyone out and breaks every second step |
| `API_URL` | site | The API as the site's server reaches it. The site does not start without it |

Without `SITE_URL` or `AUTH_SECRET`, only the panel is off: it answers 503, and the log says why.

Nobody can sign up. This command, run in the API's container, prints a link that works once, for 48 hours:

```
node apps/api/src/staff.main.ts invite <email>
```

The person chooses a password and connects an authenticator app. Run it again for someone who lost the phone or the password: the old access ends when the new link is used. `remove <email>` ends someone's access at once. Whoever has the link can enter, so the person who will use it should be the one to run the command.

A save sends the `version` it read, and is refused when someone else saved in between. An optional field that a save does not carry keeps what is stored, because a panel page opened before an update does not know the new fields.

Uploaded photos are stored in the database, already reduced (1600 px on the longer side, or 2400 px for a banner) and without metadata, so a copy of the database is a copy of everything the team typed.

To open the panel on your computer, start a Postgres, then run the API with `DATABASE_URL`, `SITE_URL=http://localhost:5173` and `AUTH_SECRET`, and `npm run dev`.

## The store

The store sells one candle at a time, and only in test: nothing is charged, the stock does not go down, and emails go only to the store and the team. Its rules live in `apps/api/src/store`. The purchase pages are in `apps/web/app/features/store`.

| Variable (API) | What it is |
| --- | --- |
| `STORE_MODE` | `test` turns the store on. Without it nothing is for sale. No value charges for real yet |
| `MERCADO_PAGO_TOKEN` | The access token of a Mercado Pago **test** account. The token of a real account is not used and the Pix stays simulated. When the account cannot be read, no Pix is made until it can. The log says which |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Checks the notices sent to `/api/webhooks/mercado-pago`. Without it they are refused, and the payment is found out by asking |
| `MELHOR_ENVIO_TOKEN` | The token of a Melhor Envio **sandbox** account |
| `RESEND_KEY`, `EMAIL_FROM` | Sends the emails. Without a domain verified at Resend, it delivers only to the owner of the account, from `onboarding@resend.dev` |

Each service whose variable is missing is simulated: two made-up shipping options, a Pix that pays itself after 12 seconds, and emails that are recorded in `outbox_emails` and not sent. The log names what is simulated when the API starts. The address of a CEP always comes from ViaCEP.

"Comprar" appears on a candle when the panel has the company data, the origin CEP and the preparation time, and that size has its weight, measures, price and stock. "Início" in the panel lists what is missing.

An order holds its unit while its Pix is valid, for an hour. The price and shipping are always worked out again by the API, and an order whose total changed is refused. An order opens only with its key, which is in its address after the `#`, so it never reaches a server log. Keep it out of logs, emails to others and analytics.

## Publishing

A push to `main` that passes the checks is published to the **test address**, https://beta.romantize.com, by the `publish` job in `.github/workflows/ci.yml`:

1. GitHub builds both images and pushes them to `ghcr.io/renatodts/romantize-web` and `romantize-api`, tagged with the commit and `main`. The server never builds: its disk is shared with another project.
2. The job asks Coolify to deploy, with the `DEVOPS_TOKEN` repository secret, and passes only when the site and the API both answer with that commit and the home shows the products.

On Coolify, the project is `Romantize` and the environment is `teste`: `romantize-web-teste` (port 3000), `romantize-api-teste` (port 3001, on `/api`, with the path prefix kept), and `romantize-db-teste`. Keep the health check of both applications on, set in Coolify itself. Without it, Coolify replaces a working version with one that does not start. The server downloads the private images with its own login to `ghcr.io`.

`SITE_ENV=test` on the site keeps the test address out of search engines and blocks the Google tag. Never set it on the real site.

`romantize.com` is still served by Netlify, from the version at commit `eaa6e6c`, disconnected from this repository since 2026-12-21. That version keeps its own contact function and database. Do not deploy to production, change DNS, or touch the Netlify site unless the project owner asked for it.

## Copying the Natal contacts

`node apps/api/src/copy-natal-contacts.main.ts` copies the contacts from the Netlify database (`SOURCE_DATABASE_URL`) to a database the API has prepared (`DATABASE_URL`). Run it before the domain moves, and again after, for the contacts that arrived meanwhile. It never writes to the source, copies each contact once even if it was deleted later, refuses swapped databases, and prints counts only.
