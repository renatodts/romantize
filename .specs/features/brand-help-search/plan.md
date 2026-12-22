# Brand, help and policy pages, search and cookie choice

**Approved**: 2026-12-21 - user: "Aprovado o estilo!" (said of the discovery document, whose step 3 is this work; he has not read this plan) and "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
**Settled mid-build:** none
**Review:** sent at fc1d742
**Fix pass:** done - what a link or the keyboard brings to the top stops below the header; the candle text has the capture's line height. Beyond the findings, the search also ignores "ao", "aroma", "cheiro" and "perfume", and it reads the collection name the panel now sends. Merged with the panel link (PR 9)
**Break the plan:** round 1 - critical: 1, high: 3 - a refusal after accepting now reloads the page, erases the cookies again before anything loads, and reaches other open tabs and pages restored by Back (19); the privacy page must say that the Natal readings measure without asking (10); the notice lifts the order bar, the WhatsApp corner and the home's index instead of covering them (17); what the Google container does is not verified: the sequence of today is kept and the check is listed for the owner (External behavior)

## Problem

The new site sells candles and says nothing else. A visitor who wants to know who makes them, how to burn one safely, how shipping works or what happens to their data finds no page, and has to ask on WhatsApp or leave. "Nossa história" on the home is a photo that leads nowhere. Someone who remembers only a scent has to look through the lists. The Google tag also loads for everyone without asking, and no page says so. The source gives no number for the cost.

When this ships, beta.romantize.com answers those questions on pages of its own, finds a candle by name, scent or moment, and measures a visit to the site only for who accepts.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| The site states a fact about the brand, a deadline or an exchange rule the owner did not give | copy uses only what romantize.com already says, the catalog, general candle care and the law; what waits for him is marked on the page and listed in `docs/dev/copy-todo.md` | 4, 8, 9 |
| A visitor who refused is measured, or one who has not answered is, on the site's pages | the tag is added by one inline script that reads the choice first; no other code adds it. A running tag cannot be stopped, so a refusal reloads every open page that has it | 17, 18, 19 |
| A Natal reading behind a printed QR code changes or stops opening | its routes, feature and styles are not touched; it keeps loading the tag as today and shows no notice; the only difference is that an earlier refusal is respected | 20 |
| The privacy page says something the site does not do | each statement was read from the code: contact form, tag, WhatsApp link, Google Fonts on the readings | 10 |
| What a visitor types in the search becomes code in the page | React escapes it, and it is cut at 60 characters | 14 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Adding the Google tag from a script, instead of from the page's HTML, loads the same container | test | the browser asks for the same address, with the same `dataLayer` as today: `e2e/cookies.spec.ts`. What the container then measures is not relied on: the network here blocks it, the test address too, and it is listed in `docs/dev/copy-todo.md` for a check before romantize.com moves |
| A purchase made at a distance can be given up within 7 days of receiving it, with the money returned | doc | Lei 8.078/1990, art. 49: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm |

## Shape

This reuses the page frame, buttons, cards, notices and catalog reader of the storefront. The rules that change an outcome (what a search finds, whether the tag may load) run in plain modules of `apps/web`, covered by Vitest; the gestures run in Playwright.

1. a visitor opens an address -> `apps/web/app/routes` (exists) - reads the catalog for the header and footer, and answers 200 even without it, except the search
2. `features/brand` and `features/help` (new) - the copy and layout of each page
3. `/busca?q=` -> `features/search` (new) - matches the words against the catalog's candles
4. `root` (exists) -> the inline tag script (exists, changes) - reads the stored choice, and adds the Google tag or not
5. `SitePage` (exists) - shows the notice while there is no choice, and stores the answer
6. out: HTML that already shows the page before any script runs

```mermaid
flowchart LR
    V[Visitor] -->|1| R[routes - exists]
    R -->|2| P[brand and help pages - new]
    R -->|3| S[features/search - new]
    V -->|4| T[root - exists] -->|accepted| G[Google tag]
    P --> N[5 SitePage - exists] -->|choice in the browser| T
```

Data: none - nothing is stored on the server; the choice stays in the visitor's browser.

States: the cookie choice.

```mermaid
stateDiagram-v2
    [*] --> Unanswered
    Unanswered --> Accepted : Aceitar
    Unanswered --> Refused : Recusar
    Accepted --> Refused : Recusar, on the privacy page
    Refused --> Accepted : Aceitar, on the privacy page
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing |
| stored data | nothing to migrate |
| readers | none |
| shared code | `GoogleTag` waits for the choice, except on the readings - caller: `root.tsx`. `SitePage`, `SiteHeader`, `SiteFooter` gain links and the notice - callers: every page of the site. `candle-details.tsx` and `home/sections.ts` gain links. The thread that links the site to the panel edits the same files; agreed with it who changes what |

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /nossa-historia`, `/como-acender`, `/ajuda`, `/envio-e-trocas`, `/privacidade`, `/termos` | nothing | the page | `200` | anyone |
| `GET /busca` | `q` | the candles found | `200`, `503` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Public addresses, listed in the approved document | the seven above, without a trailing slash in links and canonical | one `/ajuda/...` tree - the document already showed these to the owner |
| 2. Where the choice is kept, which later pages must respect | `localStorage["romantize-cookies"]` = `yes` or `no` | a cookie - the server has no use for it, and it would travel on every request |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The brand and how to light a candle (P1)

**Acceptance Criteria**

1. WHEN a visitor uses "Nossa história" in the menu or footer, or its link on the home, THEN `/nossa-historia` SHALL open, with three photos and their texts, and a way to the candles
2. WHEN a visitor uses "Como acender" in the menu, the footer or the candle page's panel THEN `/como-acender` SHALL open, with four photographed steps (first burn, wick, putting it out, reusing the glass) and the safety cares
3. The photos of these pages SHALL each be a placeholder with its file and row in `docs/dev/banners-todo.md`
4. The story SHALL state only what romantize.com already says: handmade in Florianópolis, coconut and soy wax, premium essences, the brand's phrases. No date, person or origin SHALL be invented

### S2: Help and policies (P1)

**Acceptance Criteria**

5. WHEN a visitor uses "Ajuda" in the header (computer), menu or footer THEN `/ajuda` SHALL open with links to the other help pages, questions grouped by subject, and WhatsApp; without a known number it SHALL offer Instagram
6. WHEN a visitor uses a question THEN its answer SHALL open under it, before any script runs too
7. The pages "Envio e trocas", "Privacidade" and "Termos" SHALL be reached from the footer; the candle page's "Envio" panel SHALL link to the first
8. The `/envio-e-trocas` page SHALL say that the store ships to all of Brazil, that freight and time are given on WhatsApp, and the 7 days the law gives; it SHALL not state a rule or deadline of the store
9. The `/envio-e-trocas`, `/privacidade` and `/termos` pages SHALL say near the title "Texto provisório, em revisão.", and `docs/dev/copy-todo.md` SHALL list each text that waits for the owner and what he must give
10. `/privacidade` SHALL say what is collected, where and why: WhatsApp, the Natal pages' contact form, the Google measurement and its choice, that the Natal readings measure without asking unless the visitor has refused; the visitor's rights; and the company data the team filled in, with nothing for an empty field
11. IF the catalog cannot be read THEN these six pages SHALL still answer 200

### S3: Search (P1)

**Acceptance Criteria**

12. WHEN a visitor uses "Pesquisar" in the header or menu THEN `/busca` SHALL open with the field ready to type
13. WHEN a visitor sends a search THEN the page SHALL show how many candles it found and their cards, in the site's order, and the address SHALL carry it
    - every word must start some word of the candle's name, scent, moment or collection; accents, capitals and words such as "vela", "de" and "para" are ignored
    - `cereja avela` → Doce Entardecer; `NOITE` → Calma; `vela de natal` → the three of Natal; `manha` → Clara Manhã; `velas` → all; `anha` → none
14. IF nothing is found THEN the page SHALL say so with the text searched, and offer all the candles and the scents on sale; an empty search SHALL show only the scents
15. IF the catalog cannot be read THEN it SHALL answer 503 as the lists do
16. The search SHALL work before any script runs, and a page with results SHALL ask search engines not to index it

### S4: The cookie choice (P1)

**Acceptance Criteria**

17. WHILE a visitor has not chosen, every page of the site SHALL show a notice at the bottom with "Recusar" and "Aceitar", equal in size, and a link to `/privacidade`; the Google tag SHALL not load. The notice SHALL lift the order bar, the WhatsApp button and the home's index above it, so that none is covered
18. WHEN a visitor uses "Recusar" THEN the notice SHALL leave, not return, and the tag SHALL never load; "Aceitar" SHALL load it at once and on the next pages
19. WHEN a visitor opens `/privacidade` THEN it SHALL show the current choice and both buttons; refusing after accepting SHALL erase Google's cookies, on every parent domain, and load again without the tag this page and any other open one, one restored by the back button included
    - IF the browser refuses storage THEN no notice is shown and the tag does not load
20. The three `/natal-2026/` pages SHALL keep text, look and the tag as today, except that the tag SHALL not load for who refused

### S5: Every new page (P1)

**Acceptance Criteria**

21. The new pages SHALL carry their own title, description and canonical address, fit from 320 to 1920 px, give every control 44 px on a phone and 4.5:1 of contrast, and work with the keyboard

## Out of scope

| Excluded | Why |
| --- | --- |
| Bag, checkout, account, order tracking | the store's steps |
| Editing these texts and photos in the panel | the photos can enter the panel's banner table later; texts when he asks |
| A contact form | WhatsApp is the store's service channel |
| Final legal text | the owner's, or his lawyer's |
| A notice on the readings | "menos as páginas e URLs de natal que estão no QR Code" |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Brand history, burn time and exchange rule, asked of him and not yet answered | the pages ship to beta without them; "30 a 40 horas" is what romantize.com says today | user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo"; beta is not indexed | y |
| The law's 7 days appear, though AD-016 states no exchange rule | shown as the law, not as the store's rule: AD-022 | it holds whatever he answers | y |
| What must never happen | the table above | user delegated, same words | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Style, pages, search and cookie notice: "Aprovado o estilo!" - criteria 1 to 19
- Who decides the rest: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions
- Natal: "menos as páginas e URLs de natal que estão no QR Code" - criterion 20
- Images: "vc pode usar imagens de placeholder sabe? pra banners. só anote os placeholders" - criterion 3

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Entrar" and "Sacola (0)" in the header | "Todas as velas" until they work | y - AD-016 |

## Sources

- ![Candle](../new-storefront/captures/produto-doc.jpg) - binding - "Pesquisar" and "Ajuda" in the header
- ![Home](../new-storefront/captures/home-doc.jpg) - binding - the same, over a photo
- [Novo site Romantize: descoberta](https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ), read on 2026-12-22 - binding - step 3, addresses, search by name, scent and moment, cookie notice "com recusa em um clique"
