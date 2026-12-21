# React monorepo, stage 1

**Approved**:
**Settled mid-build:** none
**Review:**
**Fix pass:**
**Break the plan:** round 1 - critical: 2, high: 5 - a script error on an old browser replaced the reading with an error page (criterion 5 widened); the Coolify test address had been left out (criterion 20, two differences listed); old Safari lost the phone layout to rewritten media queries (criterion 21); image cache in the container (criterion 22); dialog look never compared (criterion 2); Netlify database package not protected (criteria 16, 23); tests counted as real QR visits (criterion 24)

## Problem

romantize.com is four hand-written HTML pages. The three Natal readings repeat almost the same HTML and CSS, so a fix to the reading layout is made three times. There is no place for a component, a shared rule or an API route to live, and the store Renato wants (cart, payment, shipping, account, admin panel) needs all three. The source gives no number for the cost; the repository shows it in three `index.html` files and three `styles.css` files that differ only in copy, colors and drawings.

When this ships, a visitor sees and does exactly what they see and do today, at the same addresses. Renato has the site as React components in one repository with an API beside it, ready for stage 3 to add products and an admin panel without another rewrite.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| A QR code on a candle or fair card stops opening its reading | the three routes are prerendered to the paths printed in `print/natal-2026/`, and an end-to-end test opens each printed URL, query string included, on every change | 6 |
| A Natal contact typed by a visitor is lost or saved differently from today | `netlify/functions/natal-contact.mjs`, its redirect and its migration are not edited, `@netlify/database` stays in the root `package.json` at the locked version, and a test fails if any of these change; the API's copy of the rule is run against the same inputs as the function | 9, 13, 16, 23 |
| A script error or an old browser hides the reading | the dialog has its own error boundary that renders nothing, and `showModal` is called only where it exists | 5 |
| Test runs show up as candle or fair visits in the analytics | every automated browser blocks `googletagmanager.com`; the tag is checked in the HTML | 24 |
| A failed or slow contact save keeps the reading closed | the dialog closes after the request settles or after 8 seconds, as today | 11 |
| Someone buys, pays or creates an order through this stage | store routes have no logic and answer 501; the pages keep only WhatsApp buttons | 15 |
| Production changes without Renato's word | the work stays in a pull request; merging to `main` and any change on Netlify, DNS or Coolify wait for his explicit go-ahead | 19, 23 |
| The approved copy or look changes | each page is compared with the page at commit `eaa6e6c`, text and pixels, at two widths, dialog open and closed; the built CSS keeps `max-width` and `min-width` queries | 1, 2, 12, 21 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| React Router 8.5 in server mode writes a complete HTML file for each prerendered route, `build/client/natal/x/index.html` for `/natal/x/` | sandbox | 2026-12-21, throwaway app built with react-router 8.5.5 and vite 8.4.5; both files written, body text and stylesheet link present |
| `react-router-serve` answers 200 at the path with the trailing slash, 301 to it without the slash, and 404 for an unknown path | sandbox | 2026-12-21, same throwaway app, `curl` on `/`, `/natal/x`, `/natal/x/`, `/nope` |
| Node 22 runs the API's TypeScript without a build step | sandbox | 2026-12-21, `node t.ts` on Node 22.23.5 |
| The printed QR codes hold `https://romantize.com/natal-2026/<candle>/?utm_source=...` with a trailing slash and four `utm_` parameters | sandbox | 2026-12-21, the six SVG files in `print/natal-2026/` rendered and decoded |
| `react-router-serve` fixes a one-year `immutable` cache on `/assets`, so the container needs its own small server | sandbox | 2026-12-21, seen in its source and in the response headers of the throwaway app |
| Vite 8 rewrites `max-width` queries to range syntax, which older Safari ignores, unless CSS minification is off | sandbox | 2026-12-21, built with the repository's real stylesheets |
| Netlify publishes a folder of static files and keeps serving the function behind `/api/natal-contact` when only the build command and the publish folder change | doc | [Netlify file-based configuration](https://docs.netlify.com/build/configure-builds/file-based-configuration/); confirmed on a Netlify preview before the production publish |

## Shape

This reuses the four pages' markup, copy, CSS and images as they are, and the existing Netlify function and database. The rules that change an outcome (which contact is stored, how a phone is formatted, which WhatsApp message a size produces) run in plain TypeScript modules covered by Vitest; the gestures run in Playwright.

1. browser opens `/` or `/natal-2026/<candle>/` -> `apps/web` (door 1) - returns the prerendered HTML with the page's own stylesheet, then React attaches to it
2. `HomePage` (new) - renders the home sections from components and `products.ts`; choosing a size changes photo, price and WhatsApp link
3. `ReadingPage` (new) - one component for the three readings, fed by one content file per candle
4. `ContactDialog` (new) - opens once per browser, sends `POST /api/natal-contact`, closes
5. on Netlify, `netlify/functions/natal-contact.mjs` (exists) - validates and persists the row in `natal_contacts`, unchanged
6. in containers, the site's own server (door 1) sets today's headers, and `apps/api` (door 2) - Hono app with the same contact rule, a health check and 501 placeholders
7. `packages/core` (door 1) - the candle slugs and the contact payload type that web and API share
8. out: the page, and `{ ok, stored }` for a contact

```mermaid
flowchart LR
    B[Browser] -->|1 page| W[apps/web]
    W --> H[2 HomePage]
    W --> R[3 ReadingPage]
    R --> D[4 ContactDialog]
    D -->|today, Netlify| F[5 natal-contact function]
    D -->|containers| A[6 apps/api]
    F --> T[(natal_contacts)]
    A --> T2[(natal_contacts, test database)]
    W -.-> C[7 packages/core]
    A -.-> C
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none - no term changes meaning |
| stored data | nothing to migrate - `natal_contacts` keeps its shape, and stage 2 copies the rows |
| readers | none - no screen reads `natal_contacts` |
| shared code | `pages/`, `shared/` and `scripts/publish-site.sh` move into `apps/web`; callers (`grep -rn "pages/\|publish-site\|shared/"`): `netlify.toml`, root `package.json` and `package-lock.json` (gain workspaces, keep `@netlify/database`), `docs/pages.md`, `docs/netlify.md`, `AGENTS.md`, `scripts/check-natal-reading.mjs`. The docs are rewritten; the check script is removed, because it tests files that no longer exist and already expects images the pages dropped |

Data: none new - the existing `natal_contacts` table is written as today and nothing relates to it.

States: none - the contact dialog is open or closed, and criteria 7 to 11 carry its two transitions.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/health` | nothing | `{ "status": "ok" }` | `200` | anyone |
| `POST /api/natal-contact` (API, same contract as the function) | `name`, `email`, `whatsapp`, `candle` | `{ "ok", "stored" }` | `200`, `400`, `405`, `500` | anyone |
| `GET /api/cep/:cep`, `POST /api/shipping/quotes`, `POST /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/payment`, `/api/auth/*`, `/api/account/*`, `/api/admin/*`, `POST /api/webhooks/mercado-pago`, `POST /api/webhooks/melhor-envio` | ignored | `{ "error": { "code": "not_implemented" } }` | `501` | anyone; no data is read or written |
| any other `/api/*` | ignored | `{ "error": { "code": "not_found" } }` | `404` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Repository layout and web framework | npm workspaces `apps/web` (React 19, React Router 8 framework mode, server rendering on, the four pages prerendered), `apps/api`, `packages/core`; TypeScript | Next.js - it puts site and API in one application; Astro - it splits the project between two models once cart, account and panel arrive |
| 2. API framework and error shape | Hono on Node 22; errors are `{ "error": { "code": "<snake_case>" } }`, except `natal-contact`, which keeps `{ "ok": false }` | Express - no typed routes or test client built in |
| 3. Public addresses | pages at `/` and `/natal-2026/<candle>/`; images stay at `/assets/<file>` and `/natal-2026/<candle>/assets/<file>`; compiled files at `/static/<hashed file>` | compiled files in `/assets/` - they would share the one-day cache rule of the images |
| 4. Page styles | one plain CSS file per page family, linked by its route only; the admin panel later brings its own | a global stylesheet - the home and the readings both style `h1`, `.hero` and `.brand`, and the panel would leak into the public pages |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Read a candle's reading in React (P1)

A visitor who scans a QR code gets the same reading, now rendered from one `ReadingPage`.

**Acceptance Criteria**

1. WHEN a visitor opens Belém, Grande Alegria or Tesouros THEN the system SHALL show the text, in the order, of that page at commit `eaa6e6c`, character for character
2. WHEN a reading is opened at 390px or 1280px wide THEN the full-page screenshot with the dialog dismissed, and the window with the dialog open, SHALL differ from the page at `eaa6e6c` in 0.1% of pixels or fewer, and have the same height
3. The system SHALL send each reading's full text, title, description, canonical address, `og:` tags and theme color in the HTML response, before any script runs
4. The system SHALL load the Google tag `GTM-5RGXKTBG` exactly once on each page
5. IF a script fails to load, or throws, or the browser has no `dialog.showModal` THEN the page SHALL stay readable
   - scripts blocked → full reading; `showModal` missing → full reading, no dialog, no error page
6. WHEN any of the six printed QR addresses is opened THEN the system SHALL answer 200 with that candle's reading and keep the query string
   - `/natal-2026/belem/?utm_source=vela&utm_medium=qr&...` → 200, Belém; `/natal-2026/belem` without the slash → redirected to `/natal-2026/belem/`

### S2: Leave a contact, or decline (P1)

The dialog behaves as it does today.

**Acceptance Criteria**

7. WHEN a visitor opens a reading for the first time in a browser THEN the system SHALL show the "A sua vela chegou." dialog over it
8. WHEN the visitor uses "Não tenho interesse" or Escape THEN the system SHALL close the dialog, return the reading to the top, send nothing, and not open the dialog again in that browser on any of the three readings
9. WHEN the visitor fills any field and uses "Continuar" THEN the system SHALL send one `POST /api/natal-contact` with `name`, `email`, `whatsapp` and `candle`, and close the dialog
   - all fields empty → no request, dialog closes; a second press while sending → still one request
10. WHEN the visitor types a phone THEN the system SHALL format it as today
    - `48936182576` → `(48) 93618-2576`; `4836182576` → `(48) 3618-2576`; `+5548936182576` → `+55 (48) 93618-2576`; `+351912345678` → unchanged
11. IF the save fails or takes more than 8 seconds THEN the system SHALL close the dialog and show the reading

### S3: Browse the home and ask on WhatsApp (P1)

**Acceptance Criteria**

12. WHEN a visitor opens `/` THEN criteria 1 to 5 SHALL hold for the home page against its version at `eaa6e6c`, including the JSON-LD block, the "Natal" and "Rituais" links and the header background after 8px of scroll
    - WHEN the visitor uses "100 g" or "170 g" on a ritual THEN the photo, the price (R$ 50 or R$ 65) and the WhatsApp message SHALL change to that size, on that candle only, and match `eaa6e6c` in pixels

### S4: The API beside the site (P2)

**Acceptance Criteria**

13. WHEN `POST /api/natal-contact` reaches the API THEN it SHALL store or refuse the contact as the Netlify function does for the same input
    - only spaces → 200 `stored: false`; invalid JSON → 400; `GET` → 405; unknown candle → stored with no candle; database unavailable → 500 `{ "ok": false }`
14. WHEN `GET /api/health` is called THEN the API SHALL answer 200 `{ "status": "ok" }` without needing the database
15. WHEN any store route in `Surface` is called THEN the API SHALL answer 501 `not_implemented`
16. The system SHALL keep the Netlify function, its redirect and its migration byte for byte as at `eaa6e6c`

### S5: Ready to publish, not published (P2)

**Acceptance Criteria**

17. WHEN Netlify's build command runs on a clean checkout THEN it SHALL produce the four pages and their images at today's addresses in the publish folder
18. The system SHALL build one container image for the site and one for the API; run together behind one address, the contact dialog SHALL store a row in a Postgres database
19. WHEN a pull request is opened THEN GitHub SHALL run type check, tests and build; nothing is merged or published without Renato's word
20. WHEN Renato opens the test address on Coolify THEN the four pages and the contact dialog SHALL work there, saving to a test database, with search engines told not to index it - waits for the access only he can grant, and for the server disk to be below 80%
21. The built CSS SHALL keep every `max-width` and `min-width` query of the source stylesheets
22. The site container SHALL answer `/assets/*` with a one-day cache, `/static/*` with one year, pages with revalidation, and `nosniff` and `Referrer-Policy` on all of them
23. WHEN the Netlify preview is checked, before production changes, THEN a contact sent on the Netlify preview SHALL return `stored: true`
24. The automated tests SHALL make no request to `googletagmanager.com`

## Out of scope

| Excluded | Why |
| --- | --- |
| Cart, prices from a database, checkout, shipping, accounts, emails, admin panel | Renato: "Não implemente lógica de ecommerce ainda"; stages 3 to 8 |
| Moving the domain, copying the saved contacts, turning Netlify off | stage 2 |
| Any visual or copy improvement | the stage promises no visual change |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| The addresses, contact form, copy and look listed under "O site hoje" are what must not change | the `Must never` table | the plan document lists them, and Renato approved starting stage 1 from it | n |
| When the React version replaces the current site in production | after Christmas, from 26 December | the readings are opened by QR code at their peak this week, and the change brings the visitor nothing new | n |
| Netlify serves the React version between stage 1 and stage 2 | yes, with the current function and database | `main` has one site, and keeping the old pages beside the new ones would mean two sources to edit | n |

**Open questions:** `blocks go-live` - publish after Christmas, or as soon as it is ready? `open` - anything to add to the `Must never` list?

## Answers

- Q1 May stage 1 start (React in a monorepo, no visual change)?: "pode começar sim" - criteria 1-24

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Stage 1 delivers the React site at a Coolify test address, and production changes only in stage 2 | the same test address; after it is checked, Netlify also serves the React version until stage 2 | n - asked with this plan |
| "A API assume o formulário de Natal" in stage 1 | the API takes the form at the test address; in production the Netlify function keeps it until stage 2 copies the contacts | n - asked with this plan |

## Sources

- The four pages at commit `eaa6e6c` (`pages/`, `shared/`, `netlify/`) - binding - copy, look, behavior and addresses
- The six QR codes in `print/natal-2026/` - binding - the printed addresses
- [Loja Romantize: arquitetura e plano](https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH) - binding - stack, layout, API routes and what stage 1 covers
