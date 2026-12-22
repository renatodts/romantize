# Link the new site to the team panel

**Approved**: 2026-12-21 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate, given before this plan was written; he has not read this plan. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at 81b49d6
**Fix pass:** done - a form cannot be saved while one of its photos is still going up, and leaving it asks first; a new collection never takes the address `natal`, which older filter links use for the first Christmas one
**Break the plan:** round 1 - critical: 0, high: 7 - an API that stops keeps the last answer for 10 minutes, collections included, now said (3); filters use a collection's fixed address, not its name (2, 5); the number of fragrances is always counted by the site, only the ending is typed (10); photos go up one at a time (20); the order is refused when it is not the one the member saw (6); the mood field shows for every collection (15); the thread that builds the brand and help pages was told of the shared files, whoever merges last merges the other's work in, keeping the link of "Nossa história". Not taken: built-in collections for the moments a new site runs before its new API; it answers 503 there, on the test address only, and publishing fails if it lasts

## Problem

The new site at beta.romantize.com shows collections, home banners and candle texts that only a developer can change: the two collections, their names, phrases and photos are written in the code, a candle has no description of its own, its burn time is nowhere, and it can show only one photo per size. Renato is providing the real images and texts himself, and already fills in the panel. The source gives no number for the cost.

When this ships, Renato writes a candle's description and burn time, sends as many photos of it as he needs, creates and orders collections, and replaces every placeholder banner of the home and the collections, all in `/admin`, and the next visit to the site shows it.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Something already typed in the panel is lost or changed by the new database shape | the migrations only add tables and columns, and drop one check that the new foreign key replaces; no existing value is updated | 1 |
| A panel tab opened before the update erases what was typed after it | a save that does not carry a new field keeps the stored one; the version check stays | 19 |
| Two people overwrite each other's collection or banner | each has its own `version`, checked in the transaction, as products do; the order is saved only over the order the member was looking at | 6, 8 |
| An address customers already have stops working | a collection's address is made once, from its first name, and no form changes it; the lists' `colecao` filter uses that address, and still takes `natal` | 2, 5 |
| The site breaks for lack of a photo or a text | each empty photo or text has a stated fallback | 10, 12, 16 |
| The home or the readings go down with the API | `/` still answers 200, with the last banners read or the ones it was built with | 3 |
| A stranger changes the site | the new routes are under the same guard as the rest of `/api/admin` | 22 |

## External behavior

None - no third party is called. Uploaded photos stay in the database (AD-013).

## Shape

This reuses the panel's product form, photo upload, versioned saves and log, and the site's catalog reader. The rules that change an outcome run in `apps/api/src/admin`, `apps/api/src/catalog.ts` and plain modules of `apps/web`, covered by Vitest; gestures run in Playwright.

1. a member saves in `/admin` -> `apps/api/src/admin` (exists) - its new files for collections and banners check fields and version, and write the log
2. persists `collections`, `banners` (door 1), and the product's description, burn time and photos (door 2)
3. a visitor opens a page -> `catalog-reader` (exists) - reads `GET /api/catalog` (door 3), which now carries collections and banners
4. `features/home` (exists), `features/listing` (exists), `features/candle` (exists), header and footer - decide what to show for what is empty
5. out: the page with the team's texts, photos and order

```mermaid
flowchart LR
    T[Team in /admin] -->|1| A[apps/api/src/admin] -->|2 collections, banners| D[(Postgres)]
    V[Visitor] --> R[routes] -->|3| C[catalog-reader] --> G[GET /api/catalog] --> D
    R -->|4| P[features/home, features/listing, features/candle] -->|5| V
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `Collection` was one of two names in the code, now is a record with an address, a name, a phrase and photos. Branches on it today: `products.ts`, `collections.ts`, `listing.ts`, `sections.ts`, `candle-details.tsx`, `routes/collection.tsx`, the panel's product and stock pages |
| stored data | additive. Seeded: today's two collections in the site's order, their phrases and placeholder photos, and the two fixed sections of the home. Products keep their `collection` value, now a foreign key. New product columns start empty |
| readers | home, menu, footer, lists, candle page, panel's products and stock |
| shared code | `siteCollections`, `byCollection` leave `features/site/collections.ts`, and `openCollections` takes the site - callers: `site-header.tsx`, `site-footer.tsx`, `listing.ts`, `listing-page.tsx`, `sections.ts`, `candle-details.tsx`, `routes/collection.tsx`, `catalog.server.ts`. `collections` leaves `packages/core` - callers: `products.ts`, `products-page.tsx`, `stock-page.tsx`. `preparePhoto` and `storePhoto` take the longest side - callers: `admin/routes.ts`, `photo.test.ts` |

```mermaid
erDiagram
    Collection ||--o{ Product : "groups"
    Photo |o--o{ Collection : "is a banner of"
    Photo |o--o{ Banner : "fills"
    Product ||--o{ ProductPhoto : "also shows"
    Photo ||--o{ ProductPhoto : "is"
```

New: Collection, Banner, ProductPhoto. One-way constraints: collection address and name unique (door 1).

States: none - a collection shows on the site while it has a candle to show, and nothing else moves through states.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/catalog` | nothing | as today, plus `collections[]`, `banners`, and on products `collectionName`, `collectionSlug`, `description`, `photos[]`, `sizes[].burnHours` | `200` | anyone |
| `GET`, `POST /api/admin/collections` | `name` | the collections in order; the new one | `200`, `201`, `400 invalid`, `401`, `403` | staff |
| `GET`, `PUT /api/admin/collections/:id` | `version`, `name`, `text`, `homeWideId`, `homeTallId`, `pageWideId`, `pageTallId` | the collection | `200`, `400 invalid`, `401`, `403`, `404`, `409 changed_elsewhere` | staff |
| `PUT /api/admin/collections/order` | `ids`, `expected` | the collections in order | `200`, `401`, `403`, `409 changed_elsewhere` | staff |
| `GET /api/admin/banners`; `GET`, `PUT /api/admin/banners/:place` | `version`, `title`, `text`, `wideId`, `tallId` | the banner | `200`, `400 invalid`, `401`, `403`, `404`, `409 changed_elsewhere` | staff |
| `PUT /api/admin/products/:id` | as today, plus `collection`, `description`, `photos[]`, `sizes[].burnHours`, each kept when absent | the product | `200`, `400 invalid`, `401`, `403`, `404`, `409 changed_elsewhere` | staff |
| `POST /api/admin/photos?for=banner` | the image file | as today, up to 2400 px on the longer side | `201`, `400 not_an_image`, `401`, `403`, `413 too_large` | staff |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Collections and banners | `collections (id text, slug text UNIQUE, name, text, position, home_wide_id, home_tall_id, page_wide_id, page_tall_id, version)`, `lower(name)` unique; `products.collection REFERENCES collections (id)`; `banners (place text PRIMARY KEY, title, text, wide_id, tall_id, version)`, places `velas` and `historia` | a new `products.collection_id` uuid - the old version still runs beside the migration and writes `collection`; one JSON of settings - no foreign key to the photos |
| 2. Candle texts and photos | `products.description text`, `product_sizes.burn_hours integer`, `product_photos (product_id, position, photo_id, alt)` | burn time per candle - it depends on the amount of wax; free text for burn time - cannot be compared or filtered later |
| 3. Catalog answer | `collections[]: { id, slug, name, text, home: { wide, tall }, page: { wide, tall } }`, `banners: { [place]: { title, text, wide, tall } }`, a missing photo is `null` | a second route - two answers of different ages on one page |

- Nothing else in this change is hard to reverse
- `banners` also has `position`, the order the panel lists them in

## Criteria

### S1: Collections belong to the team (P1)

Renato creates, names and orders collections, and moves a candle between them.

**Acceptance Criteria**

1. WHEN the API starts on a database that already holds edited products, stock, settings and photos THEN every one of those values SHALL stay as it was, and `/`, `/velas` and both collection pages SHALL show the same names, order, texts and photos as before
2. WHEN a collection's name, phrase or order is saved THEN the next visit SHALL show it in the home, the menu, the footer, the tabs of the lists, the filters and the candle's details
3. IF the API stops THEN the pages SHALL keep its last answer, collections included, for 10 minutes; after that, or with no answer yet, `/` SHALL answer 200 with the last banners read, or the built-in ones, and no collection, and `/colecoes/<slug>` SHALL answer 503
   - an answer without collections, from an older API during an update → counts as no answer
   - renaming "Natal" keeps `/velas?colecao=natal` and `?colecao=natal-2026` working
4. WHEN a member opens "Coleções e banners" THEN the panel SHALL list the collections in the site's order, each with its photo, how many candles it has on the site, and controls to move it up or down; and, below, the two fixed sections of the home
5. WHEN a member creates a collection THEN it SHALL get a free address made from its name, last in the order, and stay off the site until it has a candle on the site; renaming it SHALL keep the address
   - "Dia das Mães" → `/colecoes/dia-das-maes`; the same name in other case → refused as `duplicate`; empty name → `required`
6. WHEN a member moves a collection THEN the order SHALL be saved at once; IF the order, or the collections, are no longer the ones the member was looking at THEN it SHALL be refused with 409
7. WHEN a member picks another collection in a product THEN the product SHALL be last in it, at the same address; IF the collection does not exist THEN it SHALL be refused
8. IF a collection or banner changed since it was opened THEN saving SHALL be refused with 409 and what was typed SHALL stay on the page
9. WHEN a visitor opens `/colecoes/<slug>` THEN an unknown address SHALL answer 404, and a collection without candles SHALL keep today's empty answer
10. The home SHALL say how many fragrances a collection has on the site, counted at each visit, followed by the phrase the team typed
    - 3 and "para desacelerar" → "Três fragrâncias para desacelerar"; 1 and no phrase → "Uma fragrância"; 11 → "11 fragrâncias"

### S2: Banners come from the panel (P1)

**Acceptance Criteria**

11. WHEN a member sends the computer and phone photos of a collection's home section, of its page, or of a fixed section of the home, and saves THEN the next visit SHALL show each at its place, the phone one on upright screens
12. IF a photo is missing THEN the site SHALL use the other shape of the same place; IF a collection's page has none THEN its home photos; IF there is none at all THEN the plain brown background with the same readable text
13. WHEN a member edits "Todas as velas" or "Nossa história" THEN title, phrase and photos SHALL change on the home; the title is required
    - a banner photo of 4000 × 2250 → stored at 2400 × 1350; a candle's photo stays at 1600 px at most
14. WHERE a photo in the panel is still one of the placeholders THEN the panel SHALL say "Foto provisória"

### S3: A candle's description and burn time (P1)

**Acceptance Criteria**

15. WHEN a member saves a description THEN the candle page SHALL show it with its paragraphs, after the mood when there is one, in place of the general sentence about the wax; the panel SHALL offer the mood in every collection; search engines and shared links SHALL get its start, cut at a word within 160 characters
16. IF there is no description THEN the page SHALL read as it does today
17. WHEN a member fills in the burn time of a size, in whole hours from 1 to 500, THEN "Detalhes da vela" SHALL show it
    - only size, 40 → "Cerca de 40 horas"; two sizes → "100 g: cerca de 25 horas" and "170 g: cerca de 40 horas"; one of two filled → only that one, with its name; none → no line
18. IF the description is over 1500 characters or the burn time is not a whole number in range THEN saving SHALL be refused beside the field
19. IF a save carries no `collection`, `description`, `photos` or `burnHours` THEN the stored ones SHALL stay

### S4: More photos of a candle (P1)

**Acceptance Criteria**

20. WHEN a member picks one or several files under "Mais fotos" THEN each SHALL be added in the order picked, up to 10, and can be described, moved and removed; files SHALL go up one at a time, and nothing reaches the site before "Salvar"
    - a file that is not a photo → its error is shown and the others stay; published without a photo's description → refused beside it
21. WHEN a visitor opens the candle THEN its page SHALL show the chosen size's photo, the other sizes', and then these, in the team's order, each once

### S5: Safe to run (P1)

**Acceptance Criteria**

22. IF a request to a new `/api/admin` route has no staff session THEN it SHALL answer 401 and change nothing
23. WHEN any of this is saved THEN the panel's first page SHALL say who changed what, in a sentence; a save that changes nothing writes nothing
24. WHEN a new page of the panel opens on a 390 px phone THEN it SHALL not scroll sideways

## Out of scope

| Excluded | Why |
| --- | --- |
| Photos and texts of the brand and help pages in the panel | those pages are being built now in another thread; `banners` takes them later as new places |
| Deleting a collection | an empty one does not show on the site, and its address may have been shared |
| Order of candles inside a collection | not asked; today's order stays |
| External photo storage | needs an account Renato has not created (AD-013) |
| Bag, checkout, search | later stages |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Labels, limits, layout of the panel pages, fallbacks | as in the criteria | user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo"; reversible on beta | y |
| The mood sentence stays when there is a description | shown before it | user delegated; what he typed should not vanish from the page | y |
| The phrase of a collection | the site counts, the team types the ending, and the panel shows the whole sentence | user delegated; a typed number would become false with the next candle | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 may Claude settle the choices in Assumptions without asking: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows; criteria 10, 12, 15

## Differences from the source

None - no new source; the approved look of the pages does not change

## Sources

- `.specs/features/new-storefront/plan.md` and the discovery document it builds - the pages these data fill
- docs/dev/banners-todo.md - the images Renato will send, their places and sizes
