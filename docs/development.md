# Development

The repository is an npm workspace. It needs Node 22.18 or later.

| Folder | What it is |
| --- | --- |
| `apps/web` | The site: React with React Router. The current pages are rendered to HTML at build time, and React takes over in the browser |
| `apps/api` | The API: Hono. Node runs its TypeScript directly, without a build |
| `packages/core` | Types and constants that the site and the API share |

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm run dev` | Starts the site at `http://localhost:5173` |
| `npm run dev:api` | Starts the API at `http://localhost:3001`. The site's development server forwards `/api` to it |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit and API tests |
| `npm run build` | Builds the site |
| `npm run e2e` | Tests the built site in a browser. Run the build first |
| `docker compose up --build` | Runs the site, the API, and a database together at `http://localhost:8080` |

The browser tests need Chromium once: `npx playwright install chromium`.

Import `test` from `e2e/test.ts` in every browser test. It blocks the Google tag, so tests do not count as visits.

## API

Every route is under `/api`. Errors are `{ "error": { "code": "not_found" } }`, except `/api/natal-contact`, which keeps the answer the readings already expect: `{ "ok": false }`.

The store routes are placeholders. They answer 501 and have no logic.

The API reads `DATABASE_URL`. Without a database, `/api/health` still answers, and saving a contact answers 500. Database changes are the SQL files in `apps/api/migrations`, applied in name order. Only `docker compose` applies them by itself, on a new database.

## Publishing

Nothing in this repository publishes the site.

- `romantize.com` is still served by Netlify, from the version at commit `eaa6e6c`. On 2026-12-21 the project owner had Netlify disconnected from this repository, so a merge changes nothing there. That version keeps its own contact function and database.
- The next home is the owner's own server, with Coolify. The images are `apps/web/Dockerfile` (port 3000) and `apps/api/Dockerfile` (port 3001), both built from the repository root, on one domain with `/api` going to the API.
- Do not deploy, change DNS, or touch the Netlify site unless that was requested.
