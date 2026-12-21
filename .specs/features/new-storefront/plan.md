# New storefront: visual base, home, lists and candle page

**Approved**: 2026-12-21 - user: "Aprovado o estilo!" (said of the discovery document and its three samples, which this plan builds; he has not read this plan) and "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
**Settled mid-build:** none
**Review:** sent at 0a8c890
**Fix pass:** done - "Limpar" unticks what was not applied; the WhatsApp corner stays on a candle address with no candle; darker photos behind white text; a list open for 10 minutes reads its prices again; a collection page ignores `colecao`; related candles show the price of the size in the photo; spacing, second photo and button color as in the samples. Beyond the findings, a candle without a scent gets a clean title
**Break the plan:** round 1 - critical: 0, high: 7 - the last WhatsApp number is kept with no limit, now said so (Must never, 24); one reader for all pages (Shape 2); no exchange rule or burn time per candle is confirmed, so neither is shown (22); a collection with no candle has its own answer (14); the WhatsApp button had no criterion (31); pages open with normal loads, so no half-loaded page can show the wrong candle (32); share images use the address that serves them (26)

## Problem

The Romantize site is a single page. A candle has no address of its own, so it cannot be found in a search or sent to a customer as a link, and there is nowhere for the future bag and checkout to live. Its look is not the one Renato wants for the brand's store: he asked for "um site completo seguindo o design system do https://www.zarahome.com/". The source gives no number for the cost.

When this ships, beta.romantize.com is a store window of several pages: a home with one full-screen photo per collection, lists of candles that can be filtered and sorted, and a page for each candle that ends in a WhatsApp order with the candle and size already written.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| A Natal reading behind a printed QR code changes or stops opening | its routes, feature folder and stylesheets are not touched, it stays prerendered, and the new pages' CSS is linked only by their own routes | 27 |
| A price more than 10 minutes out of date is shown | pages read the catalog on each visit through the reader the team panel built, which keeps products for 10 minutes at most; no price or number is written in the code. The last known WhatsApp number is kept with no limit, as the panel's plan settled | 5, 24 |
| A visitor sees one candle under another's address | pages open with normal page loads; only the list's filters change in place, and a failure there reloads the page | 32 |
| A visitor believes something is for sale online, or finds a control that leads nowhere | "Adicionar", the bag, sign-in, search and help are not drawn until they work | 2, 21 |
| The page states something about a candle that nobody confirmed | copy comes from the catalog, from the current site, or from the approved document; what is missing is not invented, and general candle care is marked for Renato's review | 22 |
| The site stops publishing or goes down when the API is down | `/` answers 200 without a catalog, and keeps sending `X-Catalog` | 24 |
| A search engine drops a candle because the API was down for a moment | a candle or list that cannot be read answers 503, never 404 | 25 |

## External behavior

None - no third party is called. A WhatsApp button is a plain `wa.me` link, as on the current site. The fonts are files in the repository.

## Shape

This reuses the catalog, its reader, price format and WhatsApp messages of the team panel's branch. The rules that change what a visitor sees (filter, sort, price range, related candles, which photo comes first, addresses, the answer's status) run in plain modules of `apps/web`, covered by Vitest; the gestures run in Playwright.

1. a visitor opens an address -> `apps/web/app/routes` (exists) - its loader asks the catalog reader
2. `catalog-reader` (exists) - reads `GET /api/catalog`, or the last answer under 10 minutes old; one reader serves every page
3. the route (new) - finds the collection or candle, and decides 200, 404 or 503
4. `features/site` (new) - header, menu, footer and WhatsApp button around the page
5. `features/listing` (new) - applies the filters, sort and view written in the address
6. out: HTML that already shows the page before any script runs; a WhatsApp link with the candle and size

```mermaid
flowchart LR
    V[Visitor] -->|1| R[routes]
    R -->|2| C[catalog-reader] --> A[GET /api/catalog]
    R -->|3 status| S[4 features/site]
    S --> H[home]
    S --> L[5 listing]
    S --> P[candle page]
    P -->|6| W[wa.me link]
    H --> L --> P
```

Data: none - nothing stored is touched; the pages only read the catalog.

States: none - the size, filters and view belong to the page and its address.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `collection` gains an address and a public name: `rituais` is `/colecoes/pequenos-rituais`, `natal-2026` is `/colecoes/natal-2026` - only the new pages read them |
| stored data | nothing to migrate |
| readers | none new of stored data; the panel keeps writing the same fields |
| shared code | `catalog-reader.ts` moves from `features/home` to `features/site` - caller: `routes/home.tsx`. `WhatsappButton` takes a class name - callers are all on the old home, which this replaces. `components/logo.tsx` and `skip-link.tsx` do not change - the readings use them. `entry.client.tsx` reloads when a failure comes after the address changed - every page. `NotFound` gains the new look - caller: `routes/not-found.tsx` (`grep -rn "WhatsappButton\|catalog-reader\|not-found"`) |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /` | nothing | the home, `X-Catalog` | `200` | anyone |
| `GET /velas` | `vista`, `aroma`, `colecao`, `tamanho`, `ordem` | the list | `200`, `503` | anyone |
| `GET /colecoes/:slug` | the same, without `colecao` | the collection | `200`, `404`, `503` | anyone |
| `GET /velas/:slug` | nothing | the candle | `200`, `404`, `503` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Public addresses, which customers will share and search engines keep | `/velas`, `/velas/<product slug>`, `/colecoes/pequenos-rituais`, `/colecoes/natal-2026`, without a trailing slash in links and canonical | the collection inside the candle's address - moving a candle to another collection would break its links |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A candle has its own page, reached from the new home (P1)

The thinnest walk: home, collection, candle, WhatsApp, inside the new header, menu and footer.

**Acceptance Criteria**

1. The new pages SHALL use Palanquin with Hind's digits, served from the site itself, on white, with the brand colors of the approved document
2. WHEN any new page opens THEN the header SHALL show the menu button and the "Romantize" wordmark, transparent over a photo and white elsewhere, and SHALL turn white once the page has scrolled past the photos; it SHALL not show search, sign-in, help or a bag
3. WHEN a visitor uses the menu button THEN a panel SHALL open from the left with "Todas as velas", each collection that has candles, WhatsApp and Instagram; Escape, the close button, and a click outside SHALL close it and return focus to the button
4. WHEN any new page opens THEN the footer SHALL show the full logo, the candle addresses, WhatsApp, Instagram and the company data the team filled in, and nothing for a field left empty
5. WHEN a visitor opens `/` THEN it SHALL show one full-screen photo per collection that has candles, starting with Pequenos Rituais, then "Todas as velas" and "Nossa história", as in `captures/home-doc.jpg` (`captures/home.html`)
   - a collection with no published candle → neither its photo nor its links
6. WHILE a home photo is on screen its name in the index at the bottom SHALL be bold, and WHEN a visitor uses a name THEN the page SHALL go to that photo, without holding the scroll
7. WHEN a visitor uses "Ver a coleção" THEN the collection's page SHALL open; "Ver todas" SHALL open `/velas`
8. WHEN a visitor opens `/velas/calma` THEN it SHALL show the candle as in `captures/produto-doc.jpg` (`captures/prod.html`, `captures/mob.html`): name, scent, price of the size on show, sizes as pills, the order button, mood text, the three links and "Combina com"
9. WHEN a visitor picks a size THEN the price, the first photo and the WhatsApp message SHALL change to it; before any choice the size on show SHALL be the largest, the last in the catalog
10. WHEN a visitor uses "Pedir no WhatsApp" THEN WhatsApp SHALL open with the store's number and "Olá! Gostaria de saber mais sobre a vela Calma, 170 g."
11. WHILE the order button is off the screen on a phone, a bar at the bottom SHALL show the name, price and the same order link; on a computer the buying column SHALL stay in view beside the photos
12. IF the slug is of no published candle, or the collection address does not exist, THEN the answer SHALL be 404 with the new look and a link to the candles

### S2: Lists can be seen, filtered and sorted (P1)

**Acceptance Criteria**

13. WHEN a visitor opens `/velas` THEN it SHALL show the candles as in `captures/list-doc.jpg` (`captures/list.html`): Pequenos Rituais first, then Natal, each in the catalog's order, with name and price
    - prices 5000 and 6500 → `R$ 50 – R$ 65`; one size, or equal prices → one price
14. WHEN a visitor opens a collection's page THEN it SHALL show its banner and only its candles; IF it has none, it SHALL answer 200, say that it has no candle now, and link to all the candles
15. WHEN a visitor picks view 1, 2 or 3 on a computer THEN the list SHALL show 2, 3 or 4 candles per row; on a phone views 1 and 2 SHALL show 1 or 2; without a choice, 4 and 2
16. WHEN a visitor applies filters THEN the list SHALL keep a candle that has any of the chosen values in every group used (scent, collection, size), and the address SHALL carry the choice
    - scent Lavanda Francesa or Chá Branco, size 100 g → Calma, Clara Manhã; an unknown value in the address → no candle for that group, not an error
17. WHILE the filter panel is open its button SHALL say how many candles the choice gives, and "Limpar" SHALL remove every filter
18. WHEN a visitor sorts THEN the list SHALL follow the choice: highlights (default), lowest price, highest price, name A to Z; ties keep the default order
    - lowest price compares each candle's cheapest size, and highest its dearest; Belém sorts before Calma, accents ignored
19. IF no candle matches THEN the list SHALL say so and offer to clear the filters
20. Filters, sort and view SHALL work from the address alone, before any script runs, and survive a reload and the back button

### S3: Details, related candles and what a search engine reads (P1)

**Acceptance Criteria**

21. The candle page SHALL offer the order only through WhatsApp
22. WHEN a visitor uses "Detalhes da vela", "Envio" or "Como acender" THEN a side panel SHALL open with that text, holding only facts from the catalog, the current site or the approved document, plus general candle care; it SHALL not state an exchange rule or a burn time per candle, which Renato has not given
23. "Combina com" SHALL show up to three other candles, those of the same collection first, each linking to its page; with no other candle it SHALL not appear
24. IF the API has never answered, or not in 10 minutes, THEN `/` SHALL answer 200 with "Todas as velas" and "Nossa história", no price, and WhatsApp only with a number it has read before, and SHALL send `X-Catalog: none`
25. IF the catalog cannot be read THEN lists and candle pages SHALL answer 503 and say the candles could not be loaded, with a way to try again
26. Each page SHALL carry its own title, description, canonical address on romantize.com, and a share image at the address that serves the page (`SITE_URL`), and a candle page SHALL carry its Product data with the prices of its sizes
27. The three `/natal-2026/` pages SHALL answer the same HTML text, fonts and colors as before this change
28. Every control SHALL work with the keyboard and be at least 44 px tall on a phone, text SHALL reach 4.5:1 contrast on its background, and no page SHALL scroll sideways from 320 to 1920 px
29. WHILE a visitor asks for less motion, nothing SHALL slide or fade
30. Every placeholder image SHALL have its row in `docs/dev/banners-todo.md`, with its file
31. WHEN any new page opens THEN a WhatsApp button SHALL stay at the bottom right corner, over the page; on a candle page on a phone the order button and its bar, which open the same conversation, SHALL take its place, and without a known number it SHALL not appear
32. WHEN a visitor follows a link THEN the browser SHALL load that page anew; IF the list fails after its filters changed THEN the page SHALL reload

## Out of scope

| Excluded | Why |
| --- | --- |
| Our story, how to light, help, shipping, privacy and terms pages, and search | the document's next step; it needs facts from Renato |
| Cookie notice | goes with the privacy page it links to |
| Bag, checkout, account, stock notice | when the store works |
| Editing collections, banners, descriptions and extra photos in the panel | the step that links the site to the panel; the catalog has one photo per size today |
| romantize.com | stays on Netlify until Renato says otherwise |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Open choices of the document (white background, wordmark only, no gifts page, home opens with Pequenos Rituais) | as written there | "Aprovado o estilo!", and he changed none of them | y |
| Copy of the side panels and the related candles' order | as in criteria 22 and 23 | user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo"; easy to change on beta | y |

**Open questions:** none - all resolved or logged above.

## Answers

- The style, the pages and the samples: "Aprovado o estilo!" - criteria 1, 5, 8, 13 / Assumptions
- Who decides the rest: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions
- Images: "vc pode usar imagens de placeholder sabe? pra banners. só anote os placeholders em algum arquivo markdown de pendentes (/docs/dev/banners-todo.md)" - criterion 30
- Natal: "menos as páginas e URLs de natal que estão no QR Code" - criterion 27

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Adicionar" above "Perguntar no WhatsApp" | one filled button, "Pedir no WhatsApp" | y - AD-016 |
| "Pesquisar", "Entrar", "Ajuda", "Sacola (0)" in the header | "Todas as velas" on a computer; the others arrive with their pages | y - AD-016 |
| "Doce 100 g" as a related candle | one card per candle, never one per size | y - AD-016 |
| four candles of the list | the six candles of the catalog | y - AD-016 |
| "Envio e troca" | "Envio", until Renato gives the exchange rule | y - AD-016 |

## Sources

- ![Home](captures/home-doc.jpg) - binding - 1440 × 900, at 1.33 scale; look of the home and header
- ![List](captures/list-doc.jpg) - binding - 1440 wide; look of the list
- ![Candle](captures/produto-doc.jpg) - binding - 1440 and 390 wide; look of the candle page
- [Novo site Romantize: descoberta](https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ), read on 2026-12-21 - binding - pages, behaviors, colors, fonts, steps
- https://www.zarahome.com/ - non-binding - user: "seguindo o design system do" - structure and rhythm, through the document's analysis; brand, copy, photos and code are Romantize's
