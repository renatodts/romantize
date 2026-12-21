# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Stage 1 ends with tested containers; the Coolify test address comes with the new CD | Renato: "Remova o CI/CD atual da netlify, vamos deixar ele desplugado. vamos configurar um CD. novo depois no meu servidor"; the plan saying so was approved with "Aprovar e começar" | active | 2026-12-21 |
| AD-002 | npm workspaces: `apps/web` (React Router 8, prerendered pages), `apps/api` (Hono), `packages/core` (types both share) | plan `react-monorepo`, door 1 and 2 | active | 2026-12-21 |
| AD-003 | API errors are `{ "error": { "code": "<snake_case>" } }`; `natal-contact` keeps `{ "ok": false }` | plan `react-monorepo`, door 2 | active | 2026-12-21 |
| AD-004 | Each page family has its own plain CSS file linked by its route; nothing is styled globally | the home and the readings both style `h1`, `.hero` and `.brand`, and the admin panel will bring its own design system | active | 2026-12-21 |
| AD-005 | CSS is built without minification | Vite's minifier rewrites `max-width` queries to a syntax older Safari ignores | active | 2026-12-21 |
