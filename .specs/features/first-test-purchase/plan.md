# First purchase, in the test store

**Approved**: 2026-12-21 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate, given before this plan was written; he has not read this plan. He approved the stage in the architecture document. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at 5970b25
**Fix pass:** done - an unreadable Mercado Pago account now counts as a gateway that does not answer, not as the simulation; the job keeps asking about open payments of orders already given up; the same form keeps its request key whether or not its last field was left; another CEP clears what the last one filled
**Break the plan:** round 1 - critical: 1, high: 5 - a production token would have charged real money in the test store, now refused unless the account says it is a test one (1b); orders that nothing could expire now have an end, and each gateway error a rule (15, 19); a new Pix renews the hour (15); a changed form is another request (10); test emails go only to the team, which also ends mail to strangers (22); the switch on the test server and the single request to Renato are now criterion 24. Not taken: canceling the first order when the customer corrects the form after a lost answer - its unit is free again within the hour

## Problem

Nobody can buy a candle on the Romantize site: every order goes to a WhatsApp conversation, where a person quotes the shipping by hand, agrees on a payment and writes the address down. The store's rules (reserve, charge, confirm) exist only in a document, so nothing shows yet whether they hold together. The source gives no number for the cost.

When this ships, Renato opens a candle at beta.romantize.com, presses "Comprar", types his address, picks a shipping price, pays with a test Pix, sees the order turn to paid by itself and gets the email. No money moves and the stock he typed does not change.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Charge an amount that differs from the one shown | the API reads the price and quotes the shipping again; the order is refused when either differs from what the page showed | 9 |
| Charge twice for one order | one order per `request_key` (unique, door 1); one open payment per order, sent with the same idempotency key until the gateway definitely refuses it | 10, 15 |
| Sell a candle that is not there | the size row is locked while the held units are counted and the order is written | 11 |
| Lose a payment that was made | a notice is stored before it is used; a job also asks the gateway about every open payment, and an order is only dropped after the gateway says the Pix can no longer be paid | 17, 18, 19 |
| Mark as paid what was not | only the gateway's own answer, read by the API, with this order's reference and amount, changes an order; a notice is never believed | 16, 17 |
| Show someone's order to another person | the order answers only to its 256-bit key, which goes in the part of the address that browsers never send, and in no log | 20 |
| Send one email twice | one row per email with a unique key, stored already written, and sent with that key; it is given up before the provider forgets the key | 22 |
| Move real money from the test store | there is no live mode in this change; a Mercado Pago credential is used only after the account itself says it is a test user, and otherwise payments stay simulated | 1, 1b |
| Touch the stock the team typed from the test store | a test order holds units only while it waits, and never changes `stock` | 12 |
| Write to a stranger from the test store | while in test, an email leaves only for the store's own address or a member of the team | 22 |
| Lose or change what is already saved | the migration only creates tables | 2 |
| Send a customer's data to the measuring tool, or to the logs | the Google tag is never on the checkout and order pages; logs carry the order's id and the kind of failure, nothing typed | 21 |
| Break the site when a service or the store is off | no "Comprar" without a working store; WhatsApp stays on every step | 3, 8 |

## External behavior

No sandbox can be reached yet: the accounts are Renato's to create. The rows marked `doc` are built against local servers that answer in the documented shape; criterion 24 is the check with the real sandboxes.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Mercado Pago creates a Pix with `POST /v1/orders` and answers `action_required` with `qr_code` and `ticket_url`; `qr_code_base64` can be empty, so the site draws the QR code | doc | [Pix by Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/pix), read 2026-12-22 |
| A Pix lives from 30 minutes to 30 days (`expiration_time`) | doc | same page |
| Repeating a creation with the same `X-Idempotency-Key` gives the same order | doc | same page requires the header; how long a key lasts is not said, so nothing relies on it beyond the hour an order lives |
| With test credentials, payer `APRO` is approved by itself, without money | doc | [Pix test purchase](https://www.mercadopago.com.br/developers/en/docs/checkout-api-v2/integration-test/pix), read 2026-12-22. The test payer has the document's own email, so the customer's is not sent |
| Money was received only in `processed` / `accredited`; `canceled`, `failed` and `expired` are over | doc | [Order status](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/status/order-status) |
| A Pix order can be canceled while `action_required` | doc | first page |
| Notices are signed with HMAC-SHA256 over `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`, are repeated every 15 minutes, and wait 22 seconds | doc | official SDK `mercadopago@3.7.0`, `utils/webhook`; [notices](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks). Whether `data.id` is signed in lower case is unclear, so both are accepted |
| Melhor Envio quotes with `POST /api/v2/me/shipment/calculate`; `custom_price` and `custom_delivery_time` are the ones to use; a service that cannot take it carries `error`; one service may come as an object instead of a list | doc | [Quote by products](https://docs.melhorenvio.com.br/reference/calculo-de-fretes-por-produtos), and the types of `@marcosgn/medusa-fulfillment-melhor-envio@1.0.3`. A quote writes nothing there |
| Resend keeps an `Idempotency-Key` for 24 hours and refuses it with another content | doc | [Idempotency keys](https://www.resend.com/docs/dashboard/emails/idempotency-keys.md) |
| ViaCEP answers `erro` for a CEP that does not exist | doc | public API, no contract; when it fails, the customer types the address |

| `GET /users/me` lists `test_user` in `tags` for a test account | doc | Mercado Livre's test users, the same accounts. The access token of a test account has the same prefix as a real one, so the prefix proves nothing. Not seen with a real answer yet: if the tag is missing, payments stay simulated and the log says so - safe, and settled when Renato saves the credential |
| Each gateway error asks for the same key or for a new one | doc | [Errors](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/integration-errors): 423, 429 and `internal_error` repeat with the same key; `idempotency_key_already_used`, `idempotency_validation_failed` and refusals of the content take a new one |
| Without a verified domain, Resend delivers only to its account's owner, from `onboarding@resend.dev` | doc | [403 with resend.dev](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain.md). The domain's DNS records are Renato's decision, before the store opens |

## Shape

This reuses the catalog, the panel's list of what is missing to sell, the database transactions, the field readers of the panel, and the site's shared look. The rules that change an outcome run in `apps/api/src/store` and in plain modules of `apps/web`, covered by Vitest; gestures run in Playwright.

1. a visitor presses "Comprar" on `features/candle` (exists) -> `/checkout?item=<size>` in `features/store` (new)
2. CEP -> `GET /api/cep/:cep` -> ViaCEP; address and size -> `POST /api/shipping/quotes` -> Melhor Envio
3. `POST /api/orders` -> `apps/api/src/store` (new) - checks price, shipping and units, persists `Order` with its items (door 1), then asks the gateway for the Pix and persists `Payment` and the first email
4. `/pedidos/<number>#<key>` reads `GET /api/orders/:number` until it is paid
5. the gateway's notice, the order page and a job every 30 seconds all end in the same function, which reads the payment at the gateway and marks the order paid once, with its emails in the same transaction
6. out: the same job sends the emails waiting in `outbox_emails`

```mermaid
sequenceDiagram
    participant V as Visitor
    participant C as features/candle
    participant W as features/store
    participant A as apps/api/src/store
    participant D as Postgres
    participant X as Mercado Pago, Melhor Envio, ViaCEP, Resend
    V->>C: 1. Comprar
    C->>W: 1. the size
    W->>A: 2. CEP and quote
    A->>X: 2. address, prices
    W->>A: 3. order
    A->>X: 3. quote again
    A->>D: 3. order and hold
    A->>X: 3. create Pix
    W->>A: 4. is it paid?
    X->>A: 5. notice
    A->>X: 5. read payment
    A->>D: 5. paid, emails
    A->>X: 6. send emails
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "can be sold online" was a list in the panel, now also decides whether "Comprar" shows: `overview.ts` and the store use the same rule |
| stored data | nothing to migrate; new tables only |
| readers | candle page, and the candle's data for search engines stays as it is; panel's first page text |
| shared code | `readCatalog` takes the store - callers: `app.ts`; `Catalog` gains `store.selling` and `sizes[].id`, `sizes[].sale` - callers building one by hand: `candle.testing.ts`, tests; `SitePage` gains `private` - callers unchanged; `root.tsx` decides the Google tag; `Movements` in the panel names the store when a movement has no person |

```mermaid
erDiagram
    ProductSize ||--o{ OrderItem : "is sold as"
    Order ||--|{ OrderItem : "has"
    Order ||--o{ Payment : "is paid by"
    Order ||--o{ OutboxEmail : "tells about"
```

New: Order, OrderItem, Payment, OutboxEmail, WebhookEvent. One-way constraints: `orders.request_key`, `outbox_emails.key` unique (door 1); one open payment per order (door 1).

```mermaid
stateDiagram-v2
    [*] --> awaiting_payment : order made, unit held for 1 hour
    awaiting_payment --> paid : gateway says accredited
    awaiting_payment --> expired : time is over and the Pix is canceled
    expired --> paid : gateway says accredited after all
```

At the gateway a payment is open, paid, or closed (canceled, failed, expired there). Refunded and charged back belong to stage 5 and are ignored here.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/catalog` | nothing | as today, plus `store.selling`, `sizes[].id`, `sizes[].sale` (`open`, `sold_out`, `off`) | `200` | anyone |
| `GET /api/cep/:cep` | CEP | `street`, `district`, `city`, `state` | `200`, `400 invalid`, `404 not_found`, `429 too_many`, `503 unavailable` | anyone, limited by address |
| `POST /api/shipping/quotes` | `sizeId`, `cep` | `priceCents`, `options[]`: `id`, `name`, `priceCents`, `days` | `200`, `400 invalid`, `409 not_for_sale`, `409 sold_out`, `422 no_shipping`, `429`, `503 unavailable` | anyone, limited |
| `POST /api/orders` | `requestKey`, `sizeId`, `shippingId`, `expected { priceCents, shippingCents }`, contact, address | `number`, `key` | `201`, `400 invalid`, `409 not_for_sale`, `sold_out`, `price_changed`, `request_reused`, `429`, `503 unavailable` | anyone, limited |
| `GET /api/orders/:number` | header `X-Order-Key` | the order, its payment, `test` | `200`, `404` for a wrong key or number | who has the key |
| `POST /api/orders/:number/payment` | header `X-Order-Key` | the order | `200`, `404`, `409 not_awaiting`, `429`, `503 unavailable` | who has the key |
| `POST /api/webhooks/mercado-pago` | the notice | nothing | `200`, `401` unsigned | Mercado Pago |

With the store off, all but the catalog answer `503 store_off`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Orders | `orders (id uuid, number bigint identity from 1001, access_key, request_key uuid UNIQUE, test boolean, status, name, email, whatsapp, cpf, address columns, items_cents, shipping_cents, total_cents, shipping_service, shipping_name, shipping_days, expires_at, paid_at, stock_short)`; `order_items (order_id, size_id, product_name, size_label, price_cents, quantity)`; `payments (id, order_id, provider, status, idempotency_key, gateway_id, qr_code, ticket_url, expires_at, checked_at)`, one open per order; `outbox_emails (key UNIQUE, recipient, subject, html, text, next_at, sent_at, failed_at)`; `webhook_events` | a `reserved` column on the size - two numbers to keep in step, and the team's count would no longer be only theirs; the key derived from a server secret - changing the secret breaks every link already sent |
| 2. Order address | `/pedidos/<number>#<key>` | the key in the path or query - it would reach server logs and the measuring tool |
| 3. Switch | `STORE_MODE=test` turns the store on; any other value leaves it off. Each service without its credential is simulated, and only in test | a `live` value now - it would open sales before refunds and orders in the panel exist |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A test purchase, end to end (P1)

A visitor buys one unit of one size, with every service simulated, and sees it paid.

**Acceptance Criteria**

1. WHERE `STORE_MODE` is `test` the store SHALL be on, and checkout, order page and emails SHALL say that it is a test and nothing is charged; with any other value the store SHALL be off
1b. IF the Mercado Pago account is not a test user, or cannot be read, THEN no order SHALL be created there, and the log SHALL say why
    - the account answers without `test_user` → simulated; the account does not answer → simulated, and asked again at the next payment
2. WHEN the API starts on a database with edited products, stock and settings THEN every one of those values SHALL stay as it was
3. WHEN the store is on, company data, origin CEP and preparation time are filled, and the size has price, photo, package and a free unit THEN its page SHALL show "Comprar" first and WhatsApp second; IF only the unit is missing THEN "Esgotada" and WhatsApp; IF anything else is missing, or the store is off, THEN today's page
4. WHEN a visitor presses "Comprar" THEN `/checkout` SHALL show the candle, the size, the price and the fields for name, email, WhatsApp, CPF and address; IF the item cannot be bought THEN it SHALL say so, with the way back and WhatsApp
5. WHEN the customer types 8 digits of CEP THEN street, district, city and state SHALL be filled in and the shipping options shown, cheapest first, with price and days; IF the CEP does not exist THEN it SHALL say so; IF the lookup fails THEN the fields SHALL stay open to typing
   - what the customer already typed in those fields for the same CEP → kept
6. The days of an option SHALL be the preparation time plus the carrier's
   - 3 and 5 → "até 8 dias úteis"
7. WHEN an option is chosen THEN the page SHALL show candle, shipping and total before the pay button; without one, the button SHALL not make an order
8. IF the quote fails or no service reaches the CEP THEN the page SHALL say so, offer "Tentar de novo" and WhatsApp, and show no invented price
9. IF the price or the shipping is no longer what the page showed THEN `POST /api/orders` SHALL answer 409 `price_changed`, no order SHALL exist, and the page SHALL show the new values and ask again
10. WHEN the same `requestKey` arrives twice, even at the same time, THEN one order SHALL exist and both answers SHALL be it; IF its content differs, or its order has expired, THEN 409 `request_reused`, and the page SHALL ask with a new key
11. IF fewer free units exist than asked THEN the order SHALL be refused with 409 `sold_out`; free units are the stock less what waiting orders hold
    - stock 1, two orders at once → one order; stock 1 and one waiting order → "Esgotada" on the candle page; that order expires → free again
12. WHEN a test order is paid THEN `stock` and its history SHALL stay as the team left them, and its hold SHALL end; WHEN an order that is not a test is paid THEN stock SHALL fall by its units, once, with the reason "Venda"
13. IF a field is empty or wrong THEN 400 SHALL name each one, and the page SHALL write the reason beside it and move there
    - CPF 111.111.111-11 → refused; a landline as WhatsApp → accepted, as in the panel; "sem complemento" is optional; more than 120 characters → refused
14. WHEN the order is made THEN the browser SHALL go to `/pedidos/<number>#<key>`, with the QR code, the code to copy, the amount and the time left; WHEN it is paid THEN the page SHALL change by itself within 15 seconds of the gateway knowing

### S2: Mercado Pago, safely (P1)

**Acceptance Criteria**

15. WHEN the Pix cannot be created THEN the order SHALL exist, its page SHALL offer "Gerar o Pix de novo", and trying again SHALL use the same idempotency key while the first may still exist, and a new one when the gateway refused it
    - silence, 423, 429, 500 `internal_error` → same key; 400, 401, 409 `idempotency_key_already_used`, 500 `idempotency_validation_failed` → new key
    - a Pix made in the 50th minute → the order waits one hour from then
16. The API SHALL mark an order paid only when the gateway's own answer is `processed` / `accredited`, with this order's reference and total
    - another amount, another reference, `action_required`, `refunded` → not paid, and logged
17. WHEN a signed notice arrives THEN it SHALL be stored and the payment read at the gateway; IF the signature is missing or wrong THEN 401 and nothing stored; the same notice twice, or together with the job, SHALL pay the order once
18. WHEN no notice arrives THEN the job SHALL find the payment by asking the gateway
19. WHEN an order's hour is over THEN it SHALL expire when no Pix was ever shown, or after the gateway confirms that the Pix is over; IF the gateway does not answer THEN it SHALL go on waiting, for 24 hours at most; IF a payment appears after it expired THEN the order SHALL become paid, and be marked as short of stock when no unit is left
    - unknown at the gateway, refunded, another amount, or made by another gateway than the one in use → over

### S3: The order is private (P1)

**Acceptance Criteria**

20. IF the key is missing or wrong THEN the order SHALL answer 404, the same as a number that does not exist
21. The checkout and order pages SHALL never load the Google tag, even after "Aceitar", and SHALL not be indexed; no log SHALL carry a name, email, CPF, address or key
    - `/privacidade` says what a purchase stores and who receives it, while the store is on

### S4: Emails (P1)

**Acceptance Criteria**

22. WHEN the Pix is ready THEN one email "Recebemos seu pedido" SHALL go to the customer, with the items, the total, the code and the link; WHEN the order is paid THEN one SHALL go to the customer and one to the store's email; IF the provider fails THEN it SHALL be tried again with growing pauses and the same key, and given up after 23 hours
    - in the test store, a customer who is neither the store nor the team → recorded as held back, never sent; the order page says so
    - the process stops between sending and recording → the retry has the same key and content
23. The emails SHALL show what the customer typed as text, never as HTML

### S5: Ready for the real sandboxes (P1)

**Acceptance Criteria**

24. WHEN Renato saves a credential in the server THEN that service alone SHALL leave the simulation, with no change to the code; the log at start SHALL say which ones are simulated; `docs/development.md` SHALL list each variable, and one message SHALL give Renato every step
25. IF one address asks too much THEN it SHALL get 429
    - lookups and quotes: 30 a minute; orders: 10 an hour; and for everyone together, 300 lookups and quotes a minute and 100 orders an hour
26. WHEN the checkout and the order page open at 390 px and at 1280 px THEN they SHALL not scroll sideways, and every control SHALL be reachable by keyboard

## Out of scope

| Excluded | Why |
| --- | --- |
| Bag with several candles, more than one unit, card, pickup, cancel, refund | stage 5 of the approved document |
| Orders in the panel, invoice mark, label, tracking | stage 7; until then the store's email is the notice of a sale |
| Customer account | stage 6 |
| Live mode | stage 8 |
| Renewing the Melhor Envio access by itself | needs the OAuth app of stage 7; the quote says in the log when the access is refused |
| Deleting old orders and stored notices | retention is decided with the legal texts of stage 8 |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| CPF at checkout | asked, required | user delegated; the invoice he issues by hand and the shipping label both need it | y |
| Hold and Pix time | 1 hour | user delegated; the gateway's minimum is 30 minutes | y |
| Simulation on beta until the accounts exist | on, and said on every page | user delegated; he can try the purchase before creating any account | y |
| Declared value in the quote | the candle's price | user delegated; a lost candle is then covered | y |
| Which services to offer | every one that Melhor Envio answers without error | user delegated | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 may Claude settle the choices in Assumptions without asking: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows; criteria 1, 6, 13, 14

## Differences from the source

None - the checkout has no capture; it follows the approved look of the site

## Sources

- https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH, the approved architecture - binding - journey, "O que nunca pode acontecer", stage 4
- https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ, the approved look - binding - letters, colors, buttons, addresses
