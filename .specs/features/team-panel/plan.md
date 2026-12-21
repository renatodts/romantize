# Team panel, stage 3

**Approved**: 2026-12-21 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate, given before this plan was written; he has not read this plan. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at 7c350dd
**Fix pass:** done - the panel's address guard uses the router's own matcher, so `/Admin` and encoded spellings are protected too; a request with no answer ends after 20 s (120 s for a photo) with the error and the retry; the daily backup of the test database is a release step, done on Coolify before the merge
**Break the plan:** round 1 - critical: 2, high: 5 - passwords could cross the network without encryption, on a second address (criterion 31, `SITE_URL` must be https); a missing `API_URL` hid the candles while the deploy passed (criterion 32, publish check); a session from before the second step could lock a member out or allow endless guesses (door 2, criteria 10, 33); no WhatsApp number was defined for a start without the API (criterion 5); a progressive photo could exhaust the API's memory (criterion 19, 512 MB); the test database has no backup (door 3, criterion 34); nothing said how panel data reaches the real store (Assumptions, AD-014)

## Problem

Candle names, prices and photos are written in the site's code, so changing a price takes a developer and a new version. The company's CNPJ, address, shipping origin, preparation time, package weights and stock are recorded nowhere the future store could read them, and Renato asked to control all of them himself. The source gives no number for the cost.

When this ships, Renato's team signs in at `/admin` with a password and a code from the phone, edits products, prices, photos, stock, shipping and company data, and the home page shows the new values on the next visit, with no new version. Visitors see the same home page as today until someone changes something.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Someone outside the team, or with only the password, reads or changes panel data | one middleware in front of every `/api/admin` route: staff role, and a session created by the second step (door 2). Sign-up is off; an account starts only from a one-time link | 8, 9, 10, 12 |
| The home page goes down, or shows an outdated price or WhatsApp number, because the API or the database is down | the home keeps the last catalog it read for at most 10 minutes; without one it hides the two shelves, and without a known number it hides the WhatsApp buttons and keeps the Instagram link. Prices and the number are never compiled into the site | 4, 5 |
| A password, code or invite link crosses the network unencrypted | the API refuses an `http` `SITE_URL` outside localhost, login routes answer only at that address, and the site redirects `/admin` there | 31 |
| A Natal reading behind a printed QR code stops opening | the readings stay prerendered and never ask the API | 6 |
| The approved look or copy of the home changes by itself | the first migration seeds today's exact products, and the existing home tests keep passing on them | 1, 2 |
| A photo publishes where it was taken | every uploaded photo is decoded and written again without metadata; the original is not kept | 19 |
| Two people editing overwrite each other without knowing | each product, stock count and settings row is saved only against the version that was read | 17, 23, 27 |
| A change leaves no trace of who made it | the change and its `admin_log` row are one transaction | 28 |
| The panel's styles, or Google's tag, reach the wrong side | panel CSS is linked only by `/admin`; the tag is not rendered there and the page's policy blocks it | 13 |
| A missing key takes the public site down, or empties the home unnoticed | the site refuses to start without `API_URL`, so Coolify keeps the old version, and publishing fails unless the home shows a fresh catalog; without `AUTH_SECRET` or `SITE_URL` the API still starts, and only the panel answers 503 | 11, 32 |
| One photo stops the API | photos are processed one at a time, up to 50 megapixels, in a container with 512 MB | 19 |
| What the team typed is lost | a daily backup of the database, and the same data goes to production at the switch | 34 |

## External behavior

No third-party service is called. These are behaviors of the libraries that hold the login and the photos.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Better Auth 1.7.31 refuses sign-up when it is off, limits sign-in to 3 tries per 10 s per address, and refuses another origin | sandbox | 2026-12-21, throwaway script on PGlite: `EMAIL_PASSWORD_SIGN_UP_DISABLED`, 429 on the 4th try, `INVALID_ORIGIN` |
| With two steps on, the password alone creates no session; five wrong codes end that attempt; a recovery code works once | sandbox | 2026-12-21, same script |
| A session opened with only the password before two steps were turned on stays valid after, so the panel must mark the sessions the second step created | sandbox | 2026-12-21, same script: the other session answered with `twoFactorEnabled: true` |
| A code typed inside an existing session is accepted without a limit of tries, and keeps that same session | sandbox | 2026-12-21, script of the break round: 40 wrong codes, never locked |
| `trustDevice` would skip the second step for 30 days, so the API never passes it on | sandbox | 2026-12-21, same script: cookie `trust_device` |
| sharp 0.35 turns a 48-megapixel JPEG into a 1600 px WebP in about half a second; a progressive one takes up to 236 MB of memory, two at once 391 MB | sandbox | 2026-12-21, throwaway scripts |
| A phone photo's rotation is applied, and its metadata is dropped, when sharp writes it again | test | `apps/api/src/admin/photo.test.ts` |

## Shape

This reuses the API's migrations and error shape, the site server, and the home's components and copy. The rules that change an outcome (who may enter, what is valid, what is published, what is missing, how a price reads, what the home falls back to) run in `apps/api`, `packages/core` and plain modules of `apps/web`, covered by Vitest; the gestures run in Playwright against the real API on an in-memory Postgres.

1. a visitor opens `/` -> `apps/web` (exists) - its loader reads `GET /api/catalog` through `API_URL`, or the last good answer
2. `apps/api` (exists) - returns published products and company data from `Product`, `ProductSize`, `Photo`, `StoreSettings` (door 1)
3. a team member opens `/admin` -> `apps/web` (exists) - sends an empty shell; the browser asks the API for everything
4. `/api/auth` (exists as a placeholder) - password, then code; persists `Session` marked with the second step (door 2)
5. staff guard (new) - lets a marked staff session through to `/api/admin`
6. `/api/admin` (exists as a placeholder) - validates, saves with the version check, writes `AdminLog` in the same transaction
7. staff command (new) - `invite <email>` prints a one-time link; `remove <email>` ends access
8. out: the panel shows the saved value, and step 1 shows it on the next visit

```mermaid
flowchart LR
    V[Visitor] -->|1| W[apps/web]
    W -->|2 catalog| A[apps/api]
    T[Team] -->|3| W
    T -->|4 password and code| L[/api/auth/]
    T --> G[5 staff guard] --> P[6 /api/admin]
    C[7 staff command] --> D
    L --> D[(Postgres)]
    P --> D
    A --> D
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none - "product", "size" and "collection" are new terms |
| stored data | new tables only; the first migration seeds today's six candles, nine sizes and their photos |
| readers | the home stops being prerendered and reads the catalog on each visit |
| shared code | `whatsappUrl` takes the number - callers (`grep -rn "whatsappUrl\|WhatsappButton"`): `whatsapp-button.tsx`, `site-header.tsx`, `site-footer.tsx`, `ritual-card.tsx`, `closing.tsx`, `natal-shelf.tsx`, `hero.tsx`, all on the home, `whatsapp.test.ts`; `whatsappPhone` leaves the code (`home-head.ts`, `site-footer.tsx`). `createApi` takes the login - callers: `main.ts`, `app.test.ts`. `Database` gains transactions - callers: `app.ts`, `main.ts`. `root.tsx` drops the Google tag under `/admin`, and `entry.client.tsx` leaves panel errors to the panel |

```mermaid
erDiagram
    Product ||--|{ ProductSize : "is sold in"
    Photo |o--o{ ProductSize : "shows"
    ProductSize ||--o{ StockMovement : "records"
    User ||--o{ Session : "opens"
    User ||--o| TwoFactor : "confirms with"
    User ||--o{ AdminLog : "changed"
    User ||--o{ StockMovement : "counted"
    StoreSettings
    StaffInvite
```

New: all of the above. One-way constraints: product slug unique, size label unique among a product's current sizes, stock never negative (door 1); invite token stored only as a hash (door 2).

```mermaid
stateDiagram-v2
    [*] --> Invited : staff command prints the link
    Invited --> Invited : link expires after 48 h, a new one replaces it
    Invited --> PasswordOnly : link used, password chosen
    PasswordOnly --> Active : first code confirmed
    Active --> Invited : lost phone or password, new link
    Active --> Removed : staff command removes
    Removed --> Invited : invited again
```

Only `Active`, in a session opened by a code, reaches `/api/admin`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/catalog` | nothing | `store`, `products[]` with `sizes[]` | `200` | anyone |
| `GET /api/photos/:id` | nothing | the WebP file, cached for a year | `200`, `404` | anyone |
| `POST /api/staff-invite` | `token`, `name`, `password` | `email` | `200`, `400`, `410 invite_expired` | anyone holding the link |
| `POST /api/auth/sign-in/email`, `/two-factor/enable`, `/two-factor/verify-totp`, `/two-factor/verify-backup-code`, `/sign-out` | Better Auth's own | Better Auth's own | Better Auth's own, `503` | anyone; every other `/api/auth` path stays 501 |
| `GET /api/admin/me` | nothing | `name`, `email` | `200`, `401 signed_out`, `403 not_staff`, `403 second_step_required`, `403 second_step_setup_required`, `503 panel_not_configured` | staff |
| `GET /api/admin/overview` | nothing | `missing[]`, `changes[]` | `200`, `401`, `403`, `503` | staff |
| `GET`, `POST /api/admin/products`; `GET`, `PUT /api/admin/products/:id` | product with sizes, `version` | the product | `200`, `201`, `401`, `403`, `400 invalid` with `fields`, `404`, `409 changed_elsewhere` | staff |
| `POST /api/admin/photos` | the image file as the body | `id`, `src`, `width`, `height` | `201`, `401`, `403`, `400 not_an_image`, `413 too_large` | staff |
| `GET /api/admin/stock`; `POST /api/admin/stock/:sizeId`; `GET /api/admin/stock/:sizeId/movements` | `quantity`, `expected`, `reason` | the count, the movements | `200`, `401`, `403`, `400 invalid`, `404`, `409 changed_elsewhere` | staff |
| `GET /api/admin/settings`; `PUT /api/admin/settings/company`; `PUT /api/admin/settings/shipping` | the form, `version` | the settings | `200`, `401`, `403`, `400 invalid`, `409 changed_elsewhere` | staff |

Login, invite and panel routes answer `421 wrong_address` at another address. Any changing `/api/admin` request from another origin gets `403 wrong_origin`. Other `/api/admin` paths answer `404` to staff.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Catalog tables | `products (id uuid, slug text UNIQUE, collection 'natal-2026' or 'rituais', name, scent, mood, published, position, version)`; `product_sizes (id uuid, product_id, label, price_cents integer, weight_g, length_cm, width_cm, height_cm, photo_id, photo_alt, stock integer CHECK >= 0, position, removed_at)`; `stock_movements`; `store_settings`, one row; `admin_log` | price as text or decimal - cents in an integer cannot be rounded wrongly; deleting rows - later orders will point at sizes |
| 2. Login | Better Auth 1.7 on the same Postgres, tables `user`, `session`, `account`, `verification`, `twoFactor` with its column names; `user.role = 'staff'`; `session.secondStep = true` only when a code opened it; confirming the first code deletes the member's other sessions, and a code is never checked inside a session of a member who already has the second step | own login - more code to get wrong; checking only `twoFactorEnabled` - lets an older password-only session in |
| 3. Photos | table `photos (id uuid, path text or data bytea, width, height)`, public address `/api/photos/<id>`; seeded ones keep `/assets/<file>` | external storage now - it needs an account and a card from Renato; the address stays the same if the files move there later. A server volume - a second thing to back up and copy to production |
| 4. Panel interface | shadcn/ui components in `apps/web/app/features/admin/ui`, Tailwind 4, `radix-ui`, linked only by the `/admin` route | chosen by Renato |
| 5. Settings of the containers | API: `SITE_URL=https://beta.romantize.com`, `AUTH_SECRET`; site: `API_URL=http://romantize-api-teste:3001`, the API's network alias on Coolify, and the same `SITE_URL` | the site reading the database itself - only the API knows the database |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The home reads its products from the database (P1)

A price changed in the database shows on the next visit.

**Acceptance Criteria**

1. WHEN the API starts on an empty database THEN it SHALL hold today's six candles, their nine sizes, prices, photos and texts, all published
2. WHEN a visitor opens `/` with that data THEN the HTML SHALL carry the same text, prices, photos and WhatsApp messages as before this change, before any script runs
3. WHEN a price, name, photo or publication changes in the database THEN the next visit to `/` SHALL show it
   - 7000 → `R$ 70`; 6990 → `R$ 69,90`; 125000 → `R$ 1.250`; unpublished product → absent
4. IF the API does not answer within 2 seconds, or answers an error, THEN `/` SHALL answer 200 with the last catalog read, when it is under 10 minutes old
5. IF there is no such catalog THEN `/` SHALL answer 200 without the two shelves, with the general WhatsApp buttons on the last number read; IF no number was read since the site started THEN those buttons SHALL be hidden and the Instagram link kept
6. WHILE the API is down the three Natal readings SHALL open as today
7. The home's copy SHALL follow the data: number of fragrances and sizes in each intro, a collection with nothing published hidden with its menu link
   - 3 → "Três fragrâncias, em 100 g e 170 g."; 1 → "Uma fragrância"; one size → no "Escolha o tamanho"

32. IF `API_URL` is missing THEN the site SHALL not start; WHEN a commit is published THEN the workflow SHALL pass only if the home answers `X-Catalog: fresh`

### S2: The team enters in two steps (P1)

**Acceptance Criteria**

8. WHEN Renato runs `node apps/api/src/staff.main.ts invite <email>` THEN it SHALL print a link that works once, for 48 hours; a new link SHALL cancel the earlier one
   - used, expired, replaced or invented token → 410; the database holds only the token's hash
9. WHEN the person opens the link and chooses a name and a password of 8 or more characters THEN the panel SHALL show a QR code and its text key, ask for the first code, then show ten recovery codes once, and only then open
10. IF a request to `/api/admin/*` has no session, a non-staff user, or a session the second step did not create THEN the system SHALL refuse it with the code in `Surface` and change nothing
    - password-only session opened before the second step was set up → 403 after it too; removed member's open session → 401
11. IF `AUTH_SECRET` or `SITE_URL` is missing THEN the API SHALL start, the catalog SHALL answer, and `/api/auth/*` and `/api/admin/*` SHALL answer 503
12. WHEN a member signs in THEN the panel SHALL ask for the password and then the code or a recovery code, and say in Portuguese when either is wrong or tried too often; "Sair" SHALL end the session
13. `/admin` pages SHALL carry no Google tag, SHALL not be indexed, cached or framed, and SHALL be the only ones that link the panel's styles
14. A new invitation to an existing member SHALL replace the password, erase the old second step and end every open session

31. The API SHALL treat a `SITE_URL` that is neither `https` nor localhost as missing, SHALL refuse login, invite and panel requests at any other address with 421 `wrong_address`, and the site SHALL redirect `/admin` from any other address to `SITE_URL`
33. WHEN a member confirms the first code THEN the system SHALL end the member's other sessions; IF a code is sent inside a session of a member who already has the second step THEN the system SHALL answer 403 without checking it

### S3: Products, prices and photos (P1)

**Acceptance Criteria**

15. WHEN a member opens Produtos THEN the panel SHALL list every product by collection with photo, sizes, prices, whether it is on the site, and what it lacks
16. WHEN a member saves a product THEN the system SHALL store its texts, sizes, prices, weights, measures and photos, or refuse with a message beside each wrong field
    - price `69,90` → 6990; `0`, `-1`, `abc` → refused; two sizes with the same name → refused; published without a size, price, photo or photo description → refused; missing weight or measures → saved, shown as lacking for sale
17. IF the product changed since it was opened THEN saving SHALL be refused with 409, and the panel SHALL say so and keep what was typed
18. WHEN a member creates a product THEN it SHALL start off the site, last in its collection; removing a size SHALL hide it from site and panel and keep its record
19. WHEN a member uploads a JPEG, PNG or WebP of up to 15 MB and 50 megapixels THEN the system SHALL store it upright, at most 1600 px on its longer side, without metadata; anything else SHALL be refused
    - photo with GPS and rotation → no metadata, upright; text file renamed as a photo → 400; 16 MB → 413

### S4: Stock (P1)

**Acceptance Criteria**

20. WHEN a member opens Estoque THEN the panel SHALL list every current size with its count
21. WHEN a member types a new count and a reason THEN the system SHALL store both and show who, when, from what and to what in that size's history
22. IF the count is negative, not whole or above 100000 THEN the system SHALL refuse it
23. IF the count changed since the page read it THEN the system SHALL refuse with 409 and the panel SHALL show the current count

### S5: Company and shipping (P1)

**Acceptance Criteria**

24. WHEN a member saves Empresa THEN the system SHALL store legal name, CNPJ, address, email and WhatsApp, refusing an invalid CNPJ, CEP, state, email or phone; every field except WhatsApp may stay empty
    - CNPJ with wrong check digits → refused; letters in the first twelve positions with right digits → accepted
25. WHEN company data is saved THEN the home's footer SHALL show the filled fields and every WhatsApp button on the home SHALL use the saved number
26. WHEN a member saves Envio THEN the system SHALL store the origin CEP, preparation time from 0 to 60 days and whether pickup in Florianópolis is offered
27. IF the settings changed since they were opened THEN saving SHALL be refused with 409
28. WHEN any product, stock or settings change is saved THEN the system SHALL record who, what and when, and the panel's first page SHALL list the latest twenty
29. The panel's first page SHALL list what is missing before the store can sell: company data, origin CEP, and each published size without weight, measures or stock
30. The panel SHALL work at 390 px and 1280 px wide, show a loading state, and show an error with a way to try again when the API does not answer

34. The test database SHALL have a daily backup on the server, kept for 14 days

## Out of scope

| Excluded | Why |
| --- | --- |
| Cart, orders, payment, freight, the "store open" switch, invoice mark | later stages of the approved plan |
| External storage for photos and backups | needs an account; photos sit in the database until then (door 3) |
| Emails, password recovery by email, a team screen | email arrives in stage 4; until then the staff command does it |
| Stock shown on the site | nothing is sold online yet |
| Reordering products, new collections | nobody asked; new products go last |
| romantize.com | still on Netlify; this reaches only the test address |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Panel design system | shadcn/ui | Renato's choice on 2026-12-21, in the architecture document | y |
| What the team types at the test address | goes to production when romantize.com moves, with the staff accounts | the panel only exists there until then, and typing twice would lose work | y |
| Product decisions not listed in the document | as written in the criteria | standing mandate quoted in `**Approved**` | y |

**Open questions:** none - Renato has to run the invite command for his own access, because the password and codes are his

## Answers

- Q1 What is configurable: "CNPJ, razão social e endereço que vão aparecer no site: deixe configurável pelo painel." - criteria 24, 25
- Q2 Packages: "Peso e medidas de cada vela já embalada, e o CEP de onde os envios saem: deixe configurável por um painel de produtos." - criteria 16, 26
- Q3 Preparation: "Prazo de preparo de um pedido: deixe configurável pelo painel." - criterion 26
- Q4 Stock: "Quantidade em estoque de cada vela e tamanho: configurável pelo painel." - criteria 20, 21
- Q5 Look: "pra landing page, use o design bonito lá, mas pro painel vamos usar um design system de dashboard" - criteria 2, 13

## Differences from the source

None - the product matches the source

## Sources

- [Loja Romantize: arquitetura e plano](https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH) - binding - what the panel controls, the two steps, and shadcn/ui
