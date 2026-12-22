# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Stage 1 ends with tested containers; the Coolify test address comes with the new CD | Renato: "Remova o CI/CD atual da netlify, vamos deixar ele desplugado. vamos configurar um CD. novo depois no meu servidor"; the plan saying so was approved with "Aprovar e começar" | active | 2026-12-21 |
| AD-002 | npm workspaces: `apps/web` (React Router 8, prerendered pages), `apps/api` (Hono), `packages/core` (types both share) | plan `react-monorepo`, door 1 and 2 | active | 2026-12-21 |
| AD-003 | API errors are `{ "error": { "code": "<snake_case>" } }`; `natal-contact` keeps `{ "ok": false }` | plan `react-monorepo`, door 2 | active | 2026-12-21 |
| AD-004 | Each page family has its own plain CSS file linked by its route; nothing is styled globally | the home and the readings both style `h1`, `.hero` and `.brand`, and the admin panel will bring its own design system | active | 2026-12-21 |
| AD-005 | CSS is built without minification | Vite's minifier rewrites `max-width` queries to a syntax older Safari ignores | active | 2026-12-21 |
| AD-006 | `main` is published to a test address by GitHub Actions: images built there, pushed to `ghcr.io`, and run by Coolify. Production is a separate step | Renato's approved architecture document; the server's disk filled from other builds on 2026-12-21 | active | 2026-12-21 |
| AD-007 | The API applies `apps/api/migrations` when it starts, recorded in `schema_migrations`. A migration only adds, because the old version still runs beside it | plan `coolify-cd`, door 2 | active | 2026-12-21 |
| AD-008 | `SITE_ENV=test` marks an address that must not count visits or be indexed. Unset means the real site | plan `coolify-cd`, criteria 6 and 7 | active | 2026-12-21 |
| AD-009 | The test address is `https://beta.romantize.com`, for now; romantize.com stays on Netlify | Renato: "Vamos por no endereço beta.romantize.com, temporário!" | active | 2026-12-21 |
| AD-010 | Pull requests to any branch run lint, types, unit tests and the build. The browser tests and the containers run only on `main`, and publishing waits for them | Renato: "testes unitários, linters, em todas as PRs (nao só as pra main), e testes E2E antes do deploy na main. teste e2e é mais caro". Moving the containers too was our choice: they also test the whole stack end to end | active | 2026-12-21 |
| AD-011 | Biome is the linter, without its formatter. A rule is switched off in `biome.json` only when it is wrong for the whole repository; one exception gets a `biome-ignore` with its reason | typescript-eslint does not support TypeScript 7 yet; Biome also covers CSS | active | 2026-12-21 |
| AD-012 | Staff sign in with Better Auth; the panel accepts only a session whose `secondStep` is true, set when a code opened it | a password-only session stays valid after the second step is set up; plan `team-panel`, door 2 | active | 2026-12-21 |
| AD-013 | Uploaded photos live in the database, at `/api/photos/<id>`, until there is an external storage account. This delays the "external storage" of the architecture document | it needs an account and a card from Renato; the address does not change when the files move | active | 2026-12-21 |
| AD-014 | What the team types at the test address goes to production when romantize.com moves: products, photos, stock, settings, log and staff accounts | the panel exists only there until then; standing mandate of 2026-12-21 | active | 2026-12-21 |
| AD-015 | The home reads the catalog from the API on each visit and never holds a price or a WhatsApp number in its code | plan `team-panel`, criteria 3 to 5 | active | 2026-12-21 |
| AD-016 | Until the store works, the public site draws no bag, "Adicionar", sign-in, search or help; WhatsApp is the buy button, and there is one card per candle; no exchange rule is stated before the owner gives one | the discovery document the owner approved ("Aprovado o estilo!"): "O botão \"Adicionar\" e a sacola só aparecem quando a compra funcionar de verdade"; its steps leave search and help for the next one | active | 2026-12-21 |
| AD-017 | Public addresses are `/velas`, `/velas/<slug>` and `/colecoes/<slug>`. A collection's address and public name are in `features/site/collections.ts` | plan `new-storefront`, door 1 | active, except that collections moved to the database: AD-019 | 2026-12-21 |
| AD-018 | The public pages, except the readings, share `features/site`: its stylesheet, header, menu and footer. Each page adds its own stylesheet. This narrows AD-004's "nothing is styled globally" to page families | plan `new-storefront` | active | 2026-12-21 |
| AD-019 | Collections and the site's large photos are records the team edits: tables `collections` and `banners`. A collection's address is made once, from its first name, and never changes; filters use it too | plan `panel-storefront-link`, door 1 | active | 2026-12-21 |
| AD-020 | A field added to a panel form is optional in the API, and absent means "keep what is stored" | a panel page opened before an update would otherwise erase it | active | 2026-12-21 |
| AD-021 | The site counts the fragrances of a collection; the team types only the end of the phrase | a typed number becomes false with the next candle | active | 2026-12-21 |
