# Orders in the team panel

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He approved the stage in the architecture document. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at 9eeb068
**Fix pass:** done - going on with a stopped purchase never pays more than what is agreed to now, and takes the invoice key that came meanwhile; a paid label missing from one answer is neither ended nor bought again; a cancellation that was asked for survives a sending by hand; a label that was not used never gives its code to the customer, and a wrong code can be removed; every correction is told, a code that comes back included; the panel shows what the label cost
**Break the plan:** round 1 - critical: 3, high: 7 - canceling alone ends when the preparation starts, and still 7 days after paying, because a parcel sent by hand is known only when someone says so (21); a shipment stays the live one until the carrier confirms its cancellation, and one posted anyway is a sent order (24, 27, door 2); setting a withdrawal aside keeps its date, tells the customer and gives 7 more days (29, door 1); a parcel that came back can be sent again, and leaves "Para cuidar" (32); a tracking code that comes after the posting is told to the customer (20); the state registration is an optional company field that goes with the invoice, and a refusal shows what Melhor Envio said (15, 19); the team's refund ends 180 days after paying, as the gateway's does (23); sending by hand takes the place of an unused label, and an item that left the cart ends (8, 19); a wrong delivery can be taken back (10). Not taken: a payment in dispute at the gateway still needs a person there, as before this stage

## Problem

A paid order reaches the team only as an email. Nobody can see the orders together, say that one was sent or handed over, or cancel one. The customer's page stops at "Pagamento confirmado". A customer cancels alone until 7 days after paying, even if the parcel already left, and loses that way out while the parcel is still travelling, though the law counts the 7 days from receiving it. The source gives no number for the cost.

When this ships, Renato opens "Pedidos" at beta.romantize.com/admin, sees what needs him, marks the invoice, gets a simulated label or types a tracking code, and the customer follows preparation, sending and delivery on the order's page and by email. Until the preparation starts the customer cancels alone; after that, and until 7 days after receiving it, the customer gives up the purchase on the same page. No money is spent and nothing typed in the panel is lost.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Spend real money on a label | the only Melhor Envio address in the code is its sandbox; a simulated label is refused for an order that is not a test | 17 |
| Pay twice for one label | one live shipment per order (unique index, door 2); it stays the live one until the carrier confirms that it was canceled; its id at Melhor Envio is saved before paying, and paying is only ever asked for that id, which the service refuses when it was paid | 18, 19 |
| Pay for a label more than the person agreed to | the price shown goes with the request; the item in the cart is removed, unpaid, when it costs more | 16 |
| Send a parcel of a canceled order without anyone knowing | canceling and buying lock the same order; canceling asks for the label's cancellation in the same transaction, and a parcel that travels anyway is told to the team | 24, 25 |
| Give the money back alone after the parcel may have left | canceling by the customer looks for a preparation or a shipment inside the transaction that locks the order, and ends 7 days after the payment | 21, 22 |
| Refuse a withdrawal the law gives | the period starts at the recorded delivery and never before; without one it does not end; a wrong one can be taken back; setting a withdrawal aside keeps its date, tells the customer and opens 7 more days; after it the page leads to WhatsApp | 10, 22, 29 |
| Return the money twice, or the stock of a sent order | the existing unique refund of a payment; stock returns only when nothing was sent | 23 |
| Tell a customer twice, or falsely, that a parcel left | emails are keyed by order and tracking code, written in the transaction that records it; only the team or the carrier's answer records it | 11, 12, 20 |
| Show customers' data to anyone outside the team | the routes are under `/api/admin`, behind its guard; the CPF is only in the order's page, never in the list, the log or an email | 1, 5 |
| Believe a notice nobody signed | the signature is checked over the raw body, and a notice only says when to ask | 26 |
| Lose or change what is already saved | the migration adds columns that are null or have a default, and one table | 28 |

## External behavior

No sandbox can be reached: the account is Renato's to create, and this container cannot reach Melhor Envio. Rows marked `doc` are built against a local server that answers in the documented shape; the check with the real sandbox joins the request already made to him.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `POST /me/cart` answers 201 with the label's `id`, `price` and status `pending`; it costs nothing, and leaves the cart by itself after 7 days | doc | [Cart](https://docs.melhorenvio.com.br/reference/inserir-fretes-no-carrinho), [buying](https://docs.melhorenvio.com.br/docs/compra-de-fretes), read 2026-12-22 |
| Correios takes one volume for each label | doc | same pages. An order whose quote needs more than one package gets no label here |
| A shipment with invoice needs its key, and the state registration of whoever has one; without one it goes with the content declaration, for which the products must be complete | doc | same pages |
| `POST /me/shipment/checkout` pays from the account's balance, and answers 422 when the label was already paid | doc | [Checkout](https://docs.melhorenvio.com.br/reference/compra-de-fretes-1) |
| `POST /me/shipment/generate` after paying; a label is valid for 20 days | doc | [Generate](https://docs.melhorenvio.com.br/reference/geracao-de-etiquetas). A repeat is not documented, so it is asked only while the label reads `released` |
| `POST /me/shipment/tracking` with label ids answers an object keyed by id, with `status` and `tracking`; the code can come up to a working day after the posting | doc | [Status](https://docs.melhorenvio.com.br/reference/rastreio-de-envios) |
| Statuses are `pending`, `released`, `generated`, `received`, `posted`, `delivered`, `undelivered`, `canceled`, `paused`, `suspended`, and `expired` by its date | doc | [Webhooks](https://docs.melhorenvio.com.br/docs/webhooks), [search](https://docs.melhorenvio.com.br/reference/pesquisar-etiqueta). Both spellings of canceled are read; an unknown one changes nothing |
| `GET /me/imprimir/pdf/{id}` gives the address of a file, in the sandbox only for Jadlog; `POST /me/shipment/print` gives a page that asks for the account's login | doc | [File](https://docs.melhorenvio.com.br/reference/impressao-de-etiquetas-em-arquivo), [print](https://docs.melhorenvio.com.br/reference/impressao-de-etiquetas). The second is used when the first fails, never in its public mode |
| `POST /me/shipment/cancel` with `reason_id` 2 cancels a label that was not posted, and the balance returns within 12 hours; `DELETE /me/cart/{id}` removes an unpaid one | doc | [Cancel](https://docs.melhorenvio.com.br/reference/cancelamento-de-etiquetas), [remove](https://docs.melhorenvio.com.br/reference/remocao-de-itens-do-carrinho) |
| Notices carry `X-ME-Signature`, HMAC-SHA256 of the body with the application's secret; 5 tries, 15 minutes apart | doc | [Webhooks](https://docs.melhorenvio.com.br/docs/webhooks). The example is base64 |
| The consumer may give up until 7 days after receiving, by the same tool used to buy, and the store confirms at once that it received this | doc | Consumer code, art. 49 ([Idec](https://idec.org.br/print/492)); [Decreto 7.962, art. 5](https://planalto.gov.br/ccivil_03/_Ato2011-2014/2013/Decreto/D7962.htm), read 2026-12-22 |

## Shape

This reuses the panel's guard, log and page pieces, and the store's cancellation, refund, email queue and job. The rules that change an outcome, filters and dates included, run in `apps/api/src/store` and in plain modules of the site, covered by Vitest; gestures run in Playwright.

1. `/admin/pedidos` -> `GET /api/admin/orders` -> `team-orders.ts` (new) - filters, searches, pages
2. `/admin/pedidos/<number>` -> `GET /api/admin/orders/:number` -> `team-orders.ts` - the whole order, its shipment and its history from `admin_log`
3. a mark (`preparing`, `invoice`, `sent`, `delivered`, `returned`, `kept`) -> `progress.ts` (new) - locks the order, checks the step, persists `Order` (door 1), log and email together
4. "Comprar etiqueta" -> `labels.ts` (new) - persists `Shipment` (door 2), then cart, payment and label through `carrier-labels.ts` (new), one saved step at a time
5. `jobs.ts` (exists) -> `parcels.ts` (new) - asks where each parcel is, finishes labels and cancels those of canceled orders; `POST /api/webhooks/melhor-envio` only makes it ask sooner
6. cancel by the team, or by the customer while nothing is being sent -> `cancel.ts` (exists)
7. "Desistir da compra" on `order-page.tsx` (exists) -> `POST /api/orders/:number/withdraw` -> `progress.ts` - records it, confirms to the customer, tells the team

```mermaid
sequenceDiagram
    participant T as Team, /admin/pedidos
    participant O as team-orders.ts, progress.ts, cancel.ts
    participant L as labels.ts, carrier-labels.ts
    participant D as Postgres
    participant M as Melhor Envio, or simulation
    participant J as jobs.ts, parcels.ts
    participant C as Customer, order-page.tsx
    T->>O: 1, 2. orders, one order
    T->>O: 3. marks
    O->>D: 3. step, log, email
    T->>L: 4. buy, with the price seen
    L->>D: 4. shipment
    L->>M: 4. cart, pay, generate
    J->>M: 5. where is it
    J->>D: 5. sent, delivered, emails
    T->>O: 6. cancel, refund
    C->>O: 7. give up
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `paid` stays the status of the payment; where the order is comes from new columns, as a `stage`. "Can cancel" of a paid order meant "paid less than 7 days ago", now also needs "not in preparation, and no shipment" - `cancel.ts`, `orders.ts`, `order-page.tsx` |
| stored data | nothing to migrate: old orders are not in preparation, not sent, without invoice; the state registration is empty |
| readers | the order page, `/conta`, the emails, "Início" of the panel; `/ajuda`, `/envio-e-trocas`, `/termos` and `/privacidade` |
| shared code | `Order` gains `stage`, `tracking`, `canWithdraw`, `withdrawalAskedAt`; `AccountOrder` gains `stage`; `Overview` gains `orders`; `LogArea` gains `order` - readers `words.ts`, `overview.tsx`; `adminRoutes` and `readOverview` take the store - callers `app.ts`, `routes.ts`; `cancelOrder` and `cancelPaid` split by who asks - callers `routes.ts`; `markReturned` also asks for the label's cancellation; `Services` gains `labels` - builders `store.ts`, `store.testing.ts`, `serve.testing.ts`; `callService` accepts an empty answer to a removal; `CompanyForm` gains `stateRegister`, optional in a save (AD-020) - `settings.ts`, `company-page.tsx` |

```mermaid
erDiagram
    Order ||--o{ Shipment : "is sent by"
    Order ||--|{ OrderItem : "has"
    Order ||--o{ Payment : "is paid by"
```

New: Shipment. One-way constraints: one live shipment for each order (door 2).

```mermaid
stateDiagram-v2
    [*] --> paid : gateway
    paid --> preparing : team
    paid --> sent : team, or carrier says posted
    preparing --> sent : team, or carrier says posted
    preparing --> delivered : team, pickup handed over
    paid --> delivered : team, pickup handed over
    sent --> delivered : team, or carrier
    sent --> undelivered : carrier
    undelivered --> delivered : team, or carrier
    undelivered --> preparing : team, the parcel came back
    sent --> preparing : team, the parcel came back
    delivered --> sent : team, it was a mistake
    paid --> canceled : customer alone within 7 days, or team
    preparing --> canceled : team
    sent --> canceled : team
    delivered --> canceled : team
    undelivered --> canceled : team
```

Giving up is not a stage: it is a mark beside any stage in which the customer no longer cancels alone, set aside by the team or ended by the cancellation. A shipment is `buying`, `ready`, `posted`, `delivered`, `undelivered`, `returned` or `canceled`; the last two are not live. `paused` and `suspended` at the carrier keep it where it is and show in the panel.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/admin/orders` | `show` (`todo`, `sent`, `done`, `unpaid`, `all`), `q`, `after` (a number) | `orders[]`, `more` | `200`, `401`, `403`, `503 store_off` | the team |
| `GET /api/admin/orders/:number` | nothing | the order for the team | `200`, `401`, `403`, `404`, `503 store_off` | the team |
| `POST /api/admin/orders/:number/{preparing,invoice,sent,delivered,returned,kept,cancel}` | `invoice`: `issued`; `sent`: `carrier`, `tracking`; `delivered`: `delivered`, false takes it back; `cancel`: `stage`, the one shown | the order for the team | `200`, `400 invalid`, `401`, `403`, `404`, `409 not_now`, `409 changed_elsewhere`, `409 refund_over`, `503 unavailable` | the team |
| `GET /api/admin/orders/:number/label` | nothing | `service`, `priceCents`, `paidCents` | `200`, `401`, `403`, `404`, `409 not_now`, `409 no_label`, `409 other_origin`, `503 unavailable` | the team |
| `POST /api/admin/orders/:number/label` | `priceCents`, `invoiceKey` | the order for the team | `200`, `400 invalid`, `401`, `403`, `404`, `409 not_now`, `409 no_label`, `409 other_origin`, `409 price_changed`, `409 label_refused`, `503 unavailable` | the team |
| `GET /api/admin/orders/:number/label/file` | nothing | `url`, null when simulated | `200`, `401`, `403`, `404`, `409 not_now`, `503 unavailable` | the team |
| `POST /api/admin/orders/:number/label/cancel` | nothing | the order for the team | `200`, `401`, `403`, `404`, `409 not_now`, `503 unavailable` | the team |
| `GET /api/orders/:number` | as today | as today, plus `stage`, `tracking`, `canWithdraw`, `withdrawalAskedAt` | `200`, `404` | who has the key |
| `POST /api/orders/:number/withdraw` | header | the order | `200`, `404`, `409 not_withdrawable`, `429` | who has the key |
| `POST /api/webhooks/melhor-envio` | the notice | nothing | `200`, `401` | Melhor Envio, signed |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Progress of an order | `orders.preparing_at`, `sent_at`, `delivered_at`, `undelivered_at`, `withdrawal_asked_at`, `withdrawal_closed_at timestamptz`, `orders.invoice_issued boolean NOT NULL DEFAULT false`; `store_settings.state_register text NOT NULL DEFAULT ''` | more values in `orders.status` - every rule about money asks whether it is `paid`, and so does the version still running during a publish |
| 2. Shipments | `shipments (id, order_id, provider 'manual'/'simulated'/'melhor-envio', status, carrier_id, service, tracking, price_cents, invoice_key, problem, by_hand, pay_asked_at, cancel_asked_at, checked_at, created_at)`; unique `(provider, carrier_id)`; unique `order_id` where `status NOT IN ('canceled', 'returned')` | columns on the order - a canceled label followed by another would erase what was paid |
| 3. Notice secret | API variable `MELHOR_ENVIO_WEBHOOK_SECRET`, optional | none - without it the job asks every 30 minutes |

- Nothing else in this change is hard to reverse

## Criteria

### S1: The team sees each order, marks the invoice and sends by hand (P1)

From the list to a parcel with a tracking code, followed by the customer.

**Acceptance Criteria**

1. IF whoever asks is not of the team THEN every route under `/api/admin/orders` SHALL answer 401 or 403 and no data
2. WHEN someone of the team opens "Pedidos" THEN the page SHALL show "Para cuidar": paid orders not yet sent or handed over, undelivered ones, those whose customer gave up, and canceled ones whose parcel or label is not back, oldest first; "Enviados", "Concluídos", "Sem pagamento" and "Todos" SHALL show the rest, newest first; each line SHALL have number, day, customer, candles, total, where it is, and whether the invoice is missing
   - delivered whose customer gave up → "Para cuidar"; pickup not handed over → "Para cuidar"; canceled → "Concluídos"
3. WHEN they search by number, name or email THEN only orders with that text SHALL show, in every state, whatever the capitals or accents; the text `%` SHALL find only that sign; an empty result SHALL say so; beyond 30 orders "Ver mais" SHALL bring the next ones, none twice
4. WHEN "Início" opens THEN it SHALL say how many orders are in "Para cuidar" and lead there
5. WHEN they open an order THEN its page SHALL show items, amounts, payment, shipping bought, name, WhatsApp with a link to the conversation, email, CPF, address, notes of test, units that were missing, and who did what and when; the number of an order that does not exist SHALL say so
6. WHEN they switch "Nota emitida" THEN it SHALL be saved at once, with who and when, and the list SHALL agree; it SHALL be possible on any order that was paid
7. WHEN they press "Começar o preparo" on a paid order THEN the customer's page SHALL say "Em preparo"; doing it twice SHALL record it once
8. WHEN they press "Marcar como enviado", with carrier and tracking code, or none, THEN the order SHALL be sent, and the customer's page and email SHALL show both; a code SHALL have letters, digits, dots and dashes only, at most 40; IF a label was bought or started and not posted THEN this sending SHALL take its place, and the page SHALL say first that an unused label should be canceled
9. IF an order is not paid, is canceled, is a pickup, was delivered or came back undelivered THEN marking it as sent SHALL answer 409 `not_now` and change nothing
10. WHEN they press "Marcar como entregue" on a sent order, or "Marcar como retirado" on a paid pickup, THEN the page SHALL ask once, and the order SHALL be delivered, with the date; WHEN they press "Ainda não foi entregue" THEN the date SHALL go away, and with it the end of the customer's period
11. The customer SHALL get "Seu pedido foi enviado" with code and carrier, once for each code, and "Pedido entregue" once for each delivery, which says until when they can give up; correcting the code SHALL send the first one again, with the new code
12. IF two people mark the same step at once THEN one record, one log line and one email SHALL exist

### S2: A label from the panel, simulated or in the sandbox (P1)

**Acceptance Criteria**

13. WHEN they press "Etiqueta" on a paid order to be delivered THEN the page SHALL show the service the customer chose, its price today and what the customer paid, and only "Comprar etiqueta" SHALL buy it
14. IF the service is no longer offered, the parcel needs more than one volume, or the order was quoted by the simulation and Melhor Envio is on, THEN 409 `no_label`; IF the origin CEP is not the one of the company's address THEN 409 `other_origin`; both SHALL lead to sending by hand
15. WHILE the invoice is marked as issued the purchase SHALL ask for its key of 44 digits and send it; the company's state registration SHALL go along when it is filled in; otherwise the label SHALL go with the content declaration, and the page SHALL say so
    - 43 digits, letters → 400 `invoiceKey`; spaces between groups → accepted; a wrong check digit → 400
16. IF the price is higher than the one shown THEN nothing SHALL be paid and 409 `price_changed` SHALL bring the new one
17. The code SHALL know no address of Melhor Envio but the sandbox; IF an order is not a test THEN a simulated label SHALL be refused
18. WHEN buying is asked twice, or by two people at once, THEN one label SHALL be paid
19. IF an answer is lost at any step THEN the page SHALL say that the label is not ready, and trying again SHALL go on from the step that was saved; the job SHALL finish a paid label, and SHALL never pay one
    - paid, answer lost → next try reads it as paid and generates it
    - balance too low, or data refused → 409 `label_refused`, and the page shows what Melhor Envio said
    - the item left the cart after 7 days, or the label expired after 20 → the shipment ends, and another can be bought
20. WHEN the carrier says that a parcel was posted, delivered or not delivered THEN the order SHALL say so within 30 minutes, with the emails of criterion 11, and the team SHALL get one email for an undelivered one; `delivered` without `posted` before SHALL send only the email of the delivery; a code that comes after the posting SHALL reach the page and the customer's email
    - a simulated label is posted 2 minutes after it is bought and delivered 2 minutes after that; its page says that there is nothing to print
27. WHEN they press "Imprimir" on a ready label THEN it SHALL open in another tab; WHEN they press "Cancelar etiqueta" before it is posted THEN another SHALL be possible once the carrier confirms; IF it was posted meanwhile THEN the order SHALL be sent, as in criterion 20

### S3: Canceling follows the parcel and the law (P1)

**Acceptance Criteria**

21. WHILE a paid order is not in preparation, has no shipment, was not handed over, and 7 days have not passed since the payment, its page SHALL let the customer cancel alone; IF that changed by the time it is asked THEN 409 `not_cancelable`, and the page SHALL show criterion 22
22. WHILE a paid order can no longer be canceled alone, until the end of the 7th day after the day of delivery, in São Paulo, the page SHALL offer "Desistir da compra"; it SHALL ask once, record it, confirm by email to the customer at once and tell the team; twice SHALL record it once; after that period the page SHALL lead to WhatsApp and the API SHALL answer 409 `not_withdrawable`
    - delivered on the 10th at 23:50 → until the 17th at 23:59; sent and never marked as delivered → no end; a pickup counts from the day it was handed over
23. WHEN the team presses "Cancelar e devolver o dinheiro" on a paid order at any stage THEN the page SHALL ask once, saying what happens to money and stock, and the order SHALL be canceled with one refund of everything and one email to the customer; IF nothing was ever sent THEN the units SHALL return to the stock; IF it was THEN the stock SHALL stay for the team to count, and the page SHALL say so; IF it was paid more than 180 days ago THEN 409 `refund_over`, and nothing SHALL change; IF the order changed since the page opened THEN 409 `changed_elsewhere`. On an unpaid order "Cancelar pedido" SHALL do what it does for the customer
24. WHEN an order with a live label is canceled, by anyone or by a refund made at Mercado Pago, THEN the label SHALL be canceled at the carrier, tried again until it says so, and the panel SHALL show it meanwhile
25. IF the parcel of a canceled order is posted THEN the customer SHALL get no email, and the team SHALL get one
29. WHEN the customer changes their mind THEN "O cliente vai ficar com o pedido" SHALL set the withdrawal aside, tell the customer by email, and let them give up again for at least 7 more days, with a new email
32. WHEN they press "O pacote voltou" on a sent or undelivered parcel THEN the order SHALL be back in preparation, and another label or sending SHALL be possible; on a canceled order it SHALL only leave "Para cuidar"

### S4: Notices, and the texts agree (P1)

**Acceptance Criteria**

26. WHEN a signed notice names a label THEN the store SHALL ask Melhor Envio about it at once; IF the signature is missing or wrong, or no secret is set, THEN 401 and nothing SHALL be asked
28. WHEN the API starts on a database with orders of the last version THEN they SHALL open as before, and every product, stock and setting SHALL stay
30. `/ajuda`, `/envio-e-trocas`, `/termos` and the emails SHALL say that canceling alone is possible for 7 days while the preparation did not start, and giving up until 7 days after receiving; `/privacidade` SHALL say what Melhor Envio receives for a label; `/conta` SHALL show where each order is
31. WHEN the new pages open at 390 px and 1280 px THEN they SHALL not scroll sideways, and every control SHALL be reachable by keyboard

## Out of scope

| Excluded | Why |
| --- | --- |
| Buying a label with real money, and Melhor Envio's real address | stage 8; it spends |
| Issuing invoices, or a field for the key outside the label | Renato, 2026-12-21: the invoice stays manual, with only an issued / not issued field |
| Renewing Melhor Envio's access | how long the token lasts is unknown until the account exists; an expired one leaves sending by hand |
| Refund of one item or of part of the money | not in the approved document |
| A label for the way back | what happens with returns is a rule Renato still has to give (`docs/dev/copy-todo.md`) |
| Unsending an email | taking back a delivery or a sending changes the page, and the emails have left |
| Several volumes, and an origin different from the company's address | sent by hand; revisit with real orders |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Until when a customer cancels alone | until the preparation starts, and 7 days at most; then they give up and the team ends it | user delegated; the parcel may already be out of the store | y |
| When the money of who gave up goes back | when the team presses the button, at any moment | user delegated; the law says at once, and only a person knows whether the parcel left. Told to him | y |
| Whether an end of the 7 days on a weekend moves | no; the page then leads to WhatsApp | user delegated; nothing is refused, a person answers | y |
| Which service the label uses | the one the customer chose | user delegated; it is what they paid for | y |
| How the label deals with the invoice | its key is asked only in the purchase of the label | user delegated; the carrier requires it, and his field stays as he asked | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 may Claude settle the choices in Assumptions without asking: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows; criteria 15, 21, 22, 23

## Differences from the source

None - the document draws the states and has no capture of these pages. Its "Devolvido" is an order whose customer gave up or whose parcel came back, and its "Reembolsado" is a canceled order with the money returned

## Sources

- https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH, the approved architecture - binding - "Estados do pedido", "Rastreio", "Emails", "Painel", "Obrigações da loja", stage 7
