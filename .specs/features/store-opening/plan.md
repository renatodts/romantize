# Getting the store ready to open

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He approved the stage in the architecture document. It does not cover opening the store, the live site, the domain, credentials, real charges or spending)
**Settled mid-build:** none
**Review:** sent at 2032bfc
**Fix pass:** done - the guide names the three real Christmas addresses; a wrong SITE_URL no longer hides the orders that were paid; an account that does not say whose it is makes no payment; a label begun in test is not paid by the real store; "Sacola" ends at the edge of the header; how long an address is kept is true in the privacy page
**Break the plan:** round 1 - critical: 1, high: 5 - a store that turned off over a setting left paid customers without their order page, refund or parcel, so "sells nothing new" is now apart from "serves the orders it has"; selling also needs the panel; test credentials that look real are told apart as far as possible, and the rest is said; the team is warned before Melhor Envio's access ends; a backup of production blocks the opening; the texts no longer promise an erasure that nothing does

## Problem

The store works only in test. The code knows no way to charge for real: the payer of every payment is Mercado Pago's test one, labels go only to the sandbox, and any missing credential is replaced by a simulation, which on a real store would hand over candles that nobody paid for. The test orders made meanwhile live in the database that is meant to go to production (AD-014), and nothing keeps a real store from acting on them. The home leads to the candles and never lets anyone buy. The privacy page, the terms and the exchange page leave out what the law asks a store to say. Nobody ever restored a backup. The source gives no number for the cost.

When this ships, beta.romantize.com works as before, in test, and a visitor buys from the home where the store sells. Opening for real becomes a list of steps that ends in one setting, with a command that says what is still missing. Nothing is charged and nothing opens now.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Charge anyone before Renato opens the store | a new purchase that charges needs `STORE_MODE=live`, which nothing sets, and every credential, at `https://romantize.com` | 1, 2 |
| Leave a customer who paid without their order, refund or parcel | with a real order in the database the store always serves it, whatever `STORE_MODE` says; a wrong setting only stops new purchases | 5 |
| Take a simulated or test payment for a real one | a live store never simulates: what has no credential fails and is tried again. Tokens starting with `TEST-`, accounts of test, accounts that cannot be read and a Pix of the sandbox are refused. The code cannot tell every test credential, so the first real purchase, with the money seen in the account, is a step of the guide after any change of key | 2, 3, 9 |
| Spend on a label for a test order, or return money of one kind with the other's account | an order of the other kind gets no payment and no label, and while there is one nothing new is sold | 5, 6 |
| Erase a real order | the command deletes only rows whose order has `test` true, refuses while the store is in test, and only counts unless it is told to erase | 7 |
| Show a secret | the check prints whether a credential works and whose account it is, never the credential; tests look for it in the output | 8 |
| Change the Christmas addresses | they are served as before; the existing tests open the three | 16 |
| Say in a legal text what the store does not do | each statement was checked against the code; what waits for Renato says so on the page | 13, 14 |
| Touch the beta database in the restore test | a new database, created and deleted for it; the beta one is only read | 15 |

## External behavior

No real account can be reached: they are Renato's to create. The rows marked `doc` are built against a local server that answers in the documented shape.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Mercado Pago's `POST /v1/orders` is the same in production, with the production token. `payer` takes `email`, `first_name`, `last_name` and `identification` (`type`, `number`) | doc | [Create order](https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-api/create-order/post), [go to production](https://www.mercadopago.com.br/developers/en/docs/checkout-api-orders/go-to-production), read 2026-12-22 |
| A test token can look like a real one (`APP_USR`). `GET /users/me` has the tag `test_user` for a test account; whether the "test credentials" of a real account have it is not documented | doc | [Pix test](https://www.mercadopago.com.br/developers/en/docs/checkout-api-v2/integration-test/pix). So the check shows whose account it is, and the first real purchase, with the money seen in the account, comes before the opening is announced: `blocks go-live` |
| Melhor Envio in production is `https://melhorenvio.com.br`, with separate accounts and tokens; a token lasts 30 days when it comes from an application | doc | [Introduction](https://docs.melhorenvio.com.br/reference/introducao-api-melhor-envio), [Sandbox](https://docs.melhorenvio.com.br/docs/sandbox), read 2026-12-22. The check reads the date inside the token |
| Resend answers `GET /domains` with each domain's `status`; a key that only sends may not read it | doc | [List domains](https://www.resend.com/docs/api-reference/domains/list-domains.md). Not being allowed is told apart from a wrong key by its code, and shown as "not checked" |

## Shape

This reuses the store's services, which already take their address as an argument, the catalog's `sale` rule, the bag and the side panel. The rules run in `apps/api/src/store` and in plain modules of the site, covered by Vitest; gestures run in Playwright.

1. `STORE_MODE` and the credentials -> `store.ts` (exists) - test as today; sells for real only when complete, at its one address; a database with real orders is always served
2. `main.ts` (exists) -> `opening.ts` (new) - which kinds of orders the database has
3. `payments.ts`, `cards.ts` (exists) -> `gateways.ts` (exists) - the payer is the order's customer in live, the test payer in test
4. `labels.ts` (exists) -> `carriers.ts`, `carrier-labels.ts` (exists) - the address of the mode
5. `check-store.main.ts` (new) -> `opening.ts` - reads the settings, asks each service who it is, prints what is missing
6. `forget-test-orders.main.ts` (new) -> `opening.ts` - counts, or erases, the test orders
7. `/` -> `home-page.tsx` (exists) -> `quick-buy.tsx` (new) - the candles of a collection, in the side panel, into the bag
8. `server/app.ts` (exists) - security headers; `app.ts` (exists) - limits on `/api/natal-contact`

```mermaid
flowchart TD
    A["1. store.ts"] -->|"test: simulations, sandboxes, test payer"| M["2. main.ts, opening.ts"]
    A -->|"live: complete, at romantize.com"| M
    A -->|"live, anything missing: nothing new is sold"| W["8. server/app.ts, app.ts"]
    M -->|"orders of the other kind: nothing new is sold"| W
    M --> G["3. payments.ts, cards.ts, gateways.ts"]
    M --> L["4. labels.ts, carriers.ts, carrier-labels.ts"]
    C["5. check-store.main.ts"] -->|"says what is missing"| M
    F["6. forget-test-orders.main.ts"] -->|"erases the test orders"| M
    H["7. home-page.tsx, quick-buy.tsx"] -->|"bag"| W
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `Store` gains `sells`, false when it only serves the orders it has - `sale.ts`, `catalog.ts`, `purchase.ts`; and `labelsUntil`, the end of Melhor Envio's access - `jobs.ts`. `Store.test` was always true, now says which store it is - `purchase.ts`, `catalog.ts`, `sale.ts`, `account/auth.ts` already branch on it; `labels.ts` does so for the order |
| stored data | nothing to migrate |
| readers | bag, checkout: "Loja em teste" only in test; `/privacidade`, `/termos`, `/envio-e-trocas`, `/ajuda` |
| shared code | `CatalogStore` gains `test` - `catalog.ts`, `bag-page.tsx`, `checkout-page.tsx`, `candle.testing.ts`; `mercadoPagoTest` becomes `mercadoPago` and `PixRequest` and `CardRequest` gain `payer` - callers `payments.ts`, `cards.ts`, `store.ts`, tests; `openCardForm` gains the payer's email - `card-payment.tsx`; `limited` takes the answer it refuses with - callers `store/routes.ts`, `account/routes.ts` keep theirs; AD-025 and AD-042 are replaced |

Data: none - only existing tables are read, and rows of test orders deleted by hand.

States: none - `STORE_MODE` and the kinds of orders are read once, when the API starts.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/catalog` | nothing | as today, plus `store.test` | `200` | anyone |
| `POST /api/natal-contact` | as today, up to 10 kB | as today; `{ "ok": false }` when refused | `200`, `400`, `413`, `429`, `500` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. The live store | `STORE_MODE=live` with `SITE_URL=https://romantize.com`, `MERCADO_PAGO_TOKEN`, `MERCADO_PAGO_PUBLIC_KEY`, `MERCADO_PAGO_WEBHOOK_SECRET`, `MELHOR_ENVIO_TOKEN`, `RESEND_KEY`, `EMAIL_FROM`; the same names as in test | one switch for each service - a store half real and half simulated gives candles away |
| 2. One kind of order in a database | with a real order, the store is the real one whatever `STORE_MODE` says; with both kinds, nothing new is sold | a filter by `test` in each query - one forgotten place spends or returns real money |
| 3. Browsers remember https | `Strict-Transport-Security: max-age=31536000`, without subdomains | with subdomains - the domain has other uses, such as `painel` |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A store that can charge for real, and stays off (P1)

With today's settings the beta is the same; with all of the real ones, at the real address, the store asks the real services.

**Acceptance Criteria**

1. WHERE `STORE_MODE` is `test` the store SHALL work as today, simulations, sandboxes and test payer included; unset or anything else than `test` and `live` SHALL keep it off, unless criterion 5 applies
2. IF `STORE_MODE` is `live` and `SITE_URL` is not https://romantize.com, or any variable of door 1 or `AUTH_SECRET` is empty, or the token starts with `TEST-`, or `EMAIL_FROM` is of `resend.dev`, THEN nothing new SHALL be sold and the log SHALL name what is missing, never a value
3. WHILE the store is live, IF Mercado Pago says that the token is of a test account, or cannot say whose it is, or answers with a Pix of its sandbox, or a credential is missing, THEN no payment SHALL be made and none SHALL be simulated; emails SHALL wait and not be marked as simulated
4. WHILE the store is live, a Pix and a card SHALL go with the customer's name, email and CPF; quotes and labels SHALL go to Melhor Envio's real address; the card form SHALL open with the customer's email; orders SHALL have `test` false; "Loja em teste" SHALL show nowhere
   - "Ana Maria Souza" → `first_name` "Ana", `last_name` "Maria Souza"; one word → no `last_name`
5. IF the database has a real order THEN, whatever `STORE_MODE` says, the order page, the panel, cancellation, refund and withdrawal SHALL go on for it; IF it has an order of the other kind, or `STORE_MODE` is not `live`, THEN nothing new SHALL be sold, and the log SHALL say why
   - live over one test order → sells nothing; test or unset over one real order → serves it, sells nothing; away from romantize.com → uses no credential
6. IF an order is not of the store's kind THEN a label for it SHALL be refused with 409 `no_label`, and a Pix or a card for it SHALL be refused
18. WHEN Melhor Envio's access ends in 7 days or less THEN the store's own address SHALL get one email saying until when, once for each date

### S2: The way to the opening (P1)

**Acceptance Criteria**

7. WHEN someone runs `forget-test-orders.main.ts` THEN it SHALL print how many test orders there are and change nothing; with `--erase` it SHALL delete them, with their items, payments, refunds, parcels, emails and history, all or nothing, and keep every real order, product, stock, setting and account; IF `STORE_MODE` is `test` THEN it SHALL refuse
8. WHEN someone runs `check-store.main.ts` THEN it SHALL print one line for each thing the live store needs - settings, whose Mercado Pago account it is, with a line asking to confirm that the credentials are the production ones, Melhor Envio's access and until when, Resend's domain, what is missing in the panel, how many sizes are for sale, test orders, whether the site asks search engines to stay away - marked as ready, missing or not checked, SHALL change nothing, and SHALL exit with 1 while anything is missing; no secret SHALL be in the output
9. The guide `docs/opening.md` SHALL have the steps, in order, from an empty production environment to the first real purchase; the backup of production, with one made and a copy outside the server, before the opening; the way back, which empties the preparation time and never changes `STORE_MODE`; and what only the owner can do

### S3: Buying from the home (P1)

**Acceptance Criteria**

10. WHERE a candle of a collection has a size for sale, its photo on the home SHALL have "Comprar" beside "Ver a coleção"; without one, the home SHALL be as it is today
11. WHEN a visitor presses "Comprar" THEN a side panel SHALL list the candles of that collection with a size for sale, with photo, name, sizes and price; WHEN they press "Adicionar" THEN one unit of the size on show SHALL be in the bag, the button SHALL say "Adicionado", and the panel SHALL lead to the bag; IF the bag cannot take another THEN it SHALL say "Já está no limite"
    - a sold out size → "Esgotada", no button; the size on show at first is the largest one for sale
12. The panel SHALL work at 390 px and 1440 px without scrolling sideways, by keyboard too, and give the focus back when it closes

### S4: Texts that match the store (P1)

**Acceptance Criteria**

13. The pages `/privacidade`, `/termos` and `/envio-e-trocas` SHALL stay marked as provisional and SHALL say: who answers for the data, what is kept, why and on what legal ground, who receives it (the payer's data at Mercado Pago included), for how long (what nothing erases by itself is said to be kept, and the period of the Christmas contacts is marked as still to be settled), the rights and how to use them; how the contract is made, prices, payment, delivery and delay, defects within the legal periods, withdrawal, and the applicable law
14. The return freight and what happens to candles that come back SHALL be marked on `/envio-e-trocas` as still to be settled, and nowhere stated as a rule

### S5: Safety before opening (P1)

**Acceptance Criteria**

15. The latest backup of the beta database SHALL be restored into a separate temporary database, compared with the original table by table, read by the application, and the temporary one deleted
16. The site SHALL refuse on every page to be shown inside another site; over https it SHALL ask browsers to remember https; `/checkout` and `/pedidos` SHALL run only the site's own scripts, plus Mercado Pago's on the order's page, on the real site too (`/sacola` shows no personal data and is measured with consent, as before); the three Christmas addresses SHALL answer as before
17. IF a request to `/api/natal-contact` is over 10 kB THEN 413; IF one address sends more than 120 in 10 minutes, or all of them more than 2000, THEN 429; both with `{ "ok": false }`, and nothing SHALL be stored

## Out of scope

| Excluded | Why |
| --- | --- |
| Opening, moving romantize.com, creating the production environment, any real charge | needs Renato's explicit go-ahead |
| Renewing Melhor Envio's access by itself | depends on the kind of token he gets; the check shows the date and the team is told 7 days before |
| A switch in the panel to pause sales | emptying the preparation time in "Envio" already stops new purchases and keeps the orders going |
| A sitemap and search engine work | belongs to moving the domain |
| Limiting scripts on pages with the Google tag | nobody saw yet what its container loads (`docs/dev/copy-todo.md`) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| How the home sells | "Comprar" opens the collection's candles beside the page | user delegated; keeps one photo per screen, as he approved | y |
| What goes to Mercado Pago about the customer | name, email and CPF | user delegated; its reference shows them and fraud checks use them | y |
| What happens to the test orders | erased by hand in production's copy, before opening | user delegated; none is of a customer | y |

**Open questions:** none for the build. For the opening, `blocks go-live` - who pays the return freight and what happens to returned candles (raised with him in the main chat); for how long the Christmas contacts are kept; whether the texts are approved; a place outside the server for the backups.

## Answers

- Q1 may Claude settle the choices in Assumptions without asking: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows; criteria 4, 7, 10, 11

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| One link on each photo of the home, "Ver a coleção" | "Comprar" beside it, only while the store sells | y - AD-045; the approved architecture document asks for it in stage 8: "a troca dos botões na página inicial" |

## Sources

- https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH, the approved architecture - binding - stage 8, "Obrigações da loja", "Riscos"
- https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ, the approved design of the site - binding - the home; its capture is `/mnt/project-files/novo-site/home-doc.jpg`
