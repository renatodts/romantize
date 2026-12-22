# Complete purchase, in the test store

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He approved the stage in the architecture document. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at dc6ec49
**Fix pass:** done - an order by card gets its email with the link when it is made; canceling a paid order says whether the page showed it as paid, and one paid unknown to the customer stays paid; the page shows only the refund of the payment that paid the order; a payment made and returned before the store heard of it cancels the order, and no email calls it repeated; `/privacidade` no longer says that the type of the card is kept
**Break the plan:** round 1 - critical: 3, high: 4 - a charge without an answer is never sent again, only looked up, so a refusal always is of the first try, and its token is never stored (17); the order names the payment that paid it, so returning a duplicate never cancels it (25, 28); the simulation now remembers what was canceled or returned (door 5); an attempt without a trace ends after 5 minutes, goes on being looked up for a day, and a notice also finds it by reference (17, 20); a payment is always asked to the gateway that made it, and a missing credential ends nothing (32); a canceled order is not given back to a repeated request, and the way to pay is not part of what makes a request the same (9); the catalog never asks the gateway (14). Not taken: keeping the request key after the checkout is reloaded - the lost order is unpaid and frees its units within the hour

## Problem

The test store sells one unit of one candle, by Pix, delivered by a carrier, and nothing can be undone. Whoever wants two candles pays shipping twice; whoever has no Pix, lives in Florianópolis, or changes their mind goes back to WhatsApp, where a person does everything by hand. A payment that arrives after the last unit was sold only raises a warning. The source gives no number for the cost.

When this ships, Renato puts several candles in a bag at beta.romantize.com, chooses delivery or pickup, pays with a simulated Pix or card, in installments if he likes, and can cancel the order on its own page and see the money marked as returned. No money moves, and what he typed in the panel stays as it is.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Charge an amount that differs from the one shown | the API reads every price and quotes the whole bag again; the order is refused when the items' total or the shipping differs | 6 |
| Charge a card twice because an answer was lost | one payment that may still be paid per order (unique index that exists); a card is sent once; when the answer is lost it stays `creating` and is looked up by its own reference, and no other payment starts meanwhile. What appears later is found by its notice or by the job, and returned | 17, 18 |
| Keep the money of a second payment, or of an order that is over | a payment that arrives for an order already paid by another one, canceled, or without units, gets a refund in the same transaction | 25 |
| Lose a refund that was promised | the refund is a row written in the transaction that cancels; a job asks the gateway until its own answer says refunded, and tells the team after a day | 24, 26 |
| Return money twice | one refund per payment (unique, door 3), always of the whole payment; the gateway refuses a second full refund | 24 |
| Say that money came back when it did not | only the gateway's answer, read by the API, ends a refund | 24 |
| Sell a candle that is not there | every size of the order is locked, always in the same order, while the held units are counted | 5 |
| See or store a card number | the form is Mercado Pago's own, in its frames; the API receives a one-time token, refuses anything else, and passes it on without storing it. The simulated form has no field for a number | 14, 16 |
| Let someone test stolen cards | five attempts per order, and ten an hour per address | 19 |
| Cancel someone else's order, or by accident | the same key that opens the order; a question before it is done | 21, 22 |
| Move real money, or touch the stock the team typed | as today: only a test account is used, and a test order never changes `stock`; canceling one does not either | 23 |
| Lose or change what is already saved | the migration adds columns and one table, and only widens the list of statuses | 27 |
| Break the site when the store is off | no "Adicionar" and no bag without a working store; WhatsApp stays | 2, 4 |

## External behavior

No sandbox can be reached yet: the accounts are Renato's to create, and this container cannot reach Mercado Pago. Rows marked `doc` are built against local servers that answer in the documented shape. The check with the real sandboxes is part of the stage 4 request to him.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| A card is charged with `POST /v1/orders`: `payment_method { id, type, token, installments }`; approved is `processed` / `accredited`; `total_amount` is the order's, and `total_paid_amount` has the interest | doc | [Cards](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/websites/cards.md), read 2026-12-22 |
| `expiration_time` must not go in a card order | doc | same page |
| A refused card answers 402 `failed`; the body may carry the order in `data` and the reason in `errors[].details` | doc | [Errors](https://www.mercadopago.com.br/developers/en/docs/checkout-api-orders/payment-management/integration-errors/api.md) gives only the 402 and that the message has the details. Both body shapes are read, and with neither the attempt still ends as refused |
| The reasons of a refusal | doc | [Reasons](https://www.mercadopago.com.br/developers/en/docs/checkout-api-orders/payment-management/improve-payment-approval/reasons-for-rejection.md); an unknown one has a general sentence |
| `GET /v1/orders` finds an order by `external_reference`, with `begin_date` and `end_date` at most 30 days apart | doc | [Search](https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-api/search-order/get). It does not say how soon a new order appears, so "not found" counts only after 5 minutes, and is asked again for a day |
| `POST /v1/orders/{id}/refund` with no body returns everything, within 180 days; then the order reads `refunded` | doc | [Refund](https://www.mercadopago.com.ar/developers/en/reference/online-payments/checkout-api/refund-order/post), [rules](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/refunds-cancellations). A second one is refused with `order_already_refunded` or `order_refund_already_in_process` |
| The Card Payment Brick gives `token`, `payment_method_id`, `installments` and, apart, `paymentTypeId`; takes the amount and the most installments; must be unmounted | doc | types of `@mercadopago/sdk-react@1.2.0`, read 2026-12-22 |
| The Brick shows the interest the account passes on to the buyer | doc | the account's own setting; not in the code |
| 3DS is off when not asked for | doc | [3DS](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/integrate-3ds) |
| Which addresses the Brick's scripts come from | doc | not listed by Mercado Pago. The order page allows its known domains; if one is missing the form says that the card did not open and offers Pix. Checked with the first real key |
| Melhor Envio packs several products, with `insurance_value` for each unit | doc | [Quote](https://docs.melhorenvio.com.br/reference/calculo-de-fretes-por-produtos) |

## Shape

This reuses the store's price, stock, order, email and job rules, and the site's side panel. The rules that change an outcome run in `apps/api/src/store` and in plain modules of `apps/web/app/features/store`, covered by Vitest; gestures run in Playwright.

1. "Adicionar" on `features/candle` (exists) -> `bag.ts` (new) in the browser's storage: size and quantity only -> the side bag, and `/sacola`
2. `/checkout` (exists) reads the bag and today's catalog; delivery -> `POST /api/shipping/quotes` with every item; pickup asks for no address
3. `POST /api/orders` -> `orders.ts` (exists) - checks prices, shipping, units and pickup, persists `Order` (door 1); starts the Pix when that was the choice
4. `/pedidos/<number>#<key>` (exists) shows the Pix or the card form; the token goes to `POST /api/orders/:number/card` -> `cards.ts` (new) persists the attempt, then asks the gateway
5. every way of learning about a payment still ends in `checkPayment` (exists), which now also starts refunds
6. "Cancelar" -> `POST /api/orders/:number/cancel` -> `cancel.ts` (new): ends the open payment, cancels, and writes the `Refund` (door 3)
7. the job (exists) settles cards without an answer, and carries out the refunds waiting

```mermaid
sequenceDiagram
    participant V as Visitor
    participant F as features/candle
    participant W as bag.ts, /checkout, /pedidos/<number>#<key>
    participant A as orders.ts, cards.ts, cancel.ts, checkPayment
    participant D as Postgres
    participant X as Mercado Pago, Melhor Envio
    V->>F: 1. Adicionar
    F->>W: 1. size, in the bag
    W->>A: 2. quote of the bag
    A->>X: 2. all items
    W->>A: 3. order
    A->>D: 3. order and hold
    V->>X: 4. card, in its own form
    X-->>W: 4. token
    W->>A: 4. token
    A->>D: 4. attempt
    A->>X: 4. charge
    A->>D: 5. paid, emails
    V->>A: 6. cancel
    A->>D: 6. canceled, refund waiting
    A->>X: 7. refund, until confirmed
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | an order can be `canceled`; "paid" no longer means "stays paid"; the main button is "Adicionar", as in the approved look, instead of "Comprar" (AD-028) |
| stored data | nothing to migrate: old orders are deliveries, paid by Pix, not canceled |
| readers | the order page and the three emails; the stock history gains the reason "Venda cancelada" |
| shared code | `Catalog` gains `store.pickupDays`, `store.cards`, `sizes[].available` - builders by hand: `candle.testing.ts`, web tests; `StockReason` gains `cancel`, not offered in the count form - readers: `stock-page.tsx`, `words.ts`; `SiteHeader` gains the bag on every page of the site; `askGateway` no longer says that a payment of another gateway is over, which changes criterion 19 of `first-test-purchase`, and `startPix` closes only a Pix of another gateway; the simulated Pix is paid after 30 seconds instead of 12, so that there is time to cancel; `createSite` allows Mercado Pago's scripts on `/pedidos/`; `callService` can return a refusal's body |

```mermaid
erDiagram
    ProductSize ||--o{ OrderItem : "is sold as"
    Order ||--|{ OrderItem : "has"
    Order ||--o{ Payment : "is paid by"
    Payment ||--o| Refund : "is returned by"
```

New: Refund, the simulation's ends; columns on Order, OrderItem and Payment. One-way constraints: `refunds.payment_id` unique (door 3).

```mermaid
stateDiagram-v2
    [*] --> awaiting_payment : order made, units held for 1 hour
    awaiting_payment --> paid : gateway says accredited
    awaiting_payment --> expired : time is over and nothing can still be paid
    awaiting_payment --> canceled : customer cancels, the open Pix ends first
    expired --> paid : paid after all, and units are left
    expired --> canceled : paid after all, no units, refund
    paid --> canceled : customer cancels within 7 days, or the gateway says it was refunded
```

A refund is `waiting` until the gateway says `refunded`, then `done`. At the gateway a payment is open, paid, refunded, or closed. A partial refund or a dispute made at Mercado Pago does not change the order; a dispute is logged.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/catalog` | nothing | as today, plus `store.pickupDays` (null: not offered), `store.cards`, `sizes[].available` (0 to 10) | `200` | anyone |
| `POST /api/shipping/quotes` | `items[] { sizeId, quantity }`, `cep` | `itemsCents`, `options[]` | `200`, `400 invalid`, `409 not_for_sale`, `409 sold_out`, `422 no_shipping`, `429`, `503 unavailable` | anyone, limited |
| `POST /api/orders` | `items[]`, `delivery` (`carrier`, `pickup`), `shippingId`, `payment` (`pix`, `card`), `expected { itemsCents, shippingCents }`, contact, address when delivered | `number`, `key` | `201`, `400 invalid`, `409 not_for_sale`, `sold_out`, `price_changed`, `request_reused`, `no_pickup`, `429`, `503 unavailable` | anyone, limited |
| `GET /api/orders/:number` | header `X-Order-Key` | as today, plus `pickup`, `card`, `canCancel`, `refund` | `200`, `404` | who has the key |
| `POST /api/orders/:number/payment` | header | the order, with a Pix; a card being checked is never replaced | `200`, `404`, `409 not_awaiting`, `409 card_checking`, `429`, `503 unavailable` | who has the key |
| `POST /api/orders/:number/card` | header, `token`, `method`, `type`, `installments` | the order; a refused card is an answer, not an error | `200`, `400 invalid`, `404`, `409 not_awaiting`, `409 too_many_cards`, `429`, `503 unavailable` | who has the key |
| `POST /api/orders/:number/cancel` | header | the order | `200`, `404`, `409 card_checking`, `409 not_cancelable`, `429`, `503 unavailable` | who has the key |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Orders and items | `orders.status` also `canceled`; `orders.pickup boolean NOT NULL DEFAULT false` (then the address columns are empty text), `orders.canceled_at timestamptz`, `orders.paid_by uuid` (the payment that paid it, filled in for the orders already paid); `order_items.taken integer NOT NULL DEFAULT 0`, the units that left the stock | nullable address columns - the version still running reads them as text; `refunded` as a status - an order can be canceled long before the money is back |
| 2. Payments | `payments.method text NOT NULL DEFAULT 'pix'` (`pix`, `card`), `installments integer`, `charged_cents integer`, `problem text`. A card's `external_reference` is the payment's id, so each attempt can be found | the order's id as reference - two attempts of one order could not be told apart |
| 3. Refunds | `refunds (id, payment_id UNIQUE, status 'waiting' / 'done', created_at, next_at, attempts, warned_at, done_at)` | a column on the payment - the job would have nothing of its own to pick up |
| 5. Simulation | `simulated_ends (gateway_id PRIMARY KEY, state 'canceled' / 'refunded')`; everything else about a simulated payment stays in its id | memory of the process - a restart would forget a refund and say that the money was not returned |
| 4. Bag | `localStorage["romantize-bag"]` = `[{ "size": "<uuid>", "quantity": 2 }]`, never a price or a name | a bag in the database - it needs an account or a cookie |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A bag with several candles, end to end (P1)

A visitor puts different candles and quantities in the bag, sees one shipping price, and pays them together by Pix.

**Acceptance Criteria**

1. WHEN a visitor presses "Adicionar" on a candle that is on sale THEN one unit of the chosen size SHALL go in the bag, the button SHALL say "Adicionado" for a moment, and the side bag SHALL open with photo, name, size, quantity, price and total
2. WHILE the store sells, the top of every page of the site SHALL show the bag with its number of candles, and `/sacola` SHALL show the same content; WHILE it does not, neither the bag nor "Adicionar" SHALL appear, and WhatsApp SHALL be the button, as today
3. WHEN the visitor presses "+" or "−" or "Remover" THEN quantity, line and total SHALL change at once, in every open tab, and stay after the browser closes; the quantity SHALL go from 1 to the units free, at most 10
4. WHEN the bag opens THEN each price SHALL be today's; IF fewer units are free than the bag has THEN the quantity SHALL go down to them, with a note; IF a size is sold out or left the site THEN it SHALL be marked and left out of the total and of the order; IF nothing can be bought THEN there SHALL be no checkout button; an empty bag SHALL say so and lead to `/velas`
   - stored text that is not a bag, a size twice, a quantity of 0, 1.5 or 999 → read as an empty bag, one line, dropped, and 10
5. IF any item has fewer free units than asked THEN the whole order SHALL be refused with 409 `sold_out`, and the checkout SHALL show the new quantities and ask again
   - two orders at once with the same two sizes in opposite order, one unit of each → one order and one refusal, never a deadlock
6. IF the total of the items or the shipping differs from what the page showed THEN 409 `price_changed`, and no order SHALL exist
   - two prices that change by the same amount in opposite directions → the total is the one shown, so the order is made, with today's prices
7. WHEN shipping is quoted THEN every item SHALL go in one quote, with its measures, quantity and price; the options SHALL be those for the whole bag; the bag SHALL also quote by CEP, before the checkout
8. IF the list is empty, has more than 20 sizes, repeats one, or has a quantity out of 1 to 10 THEN the API SHALL answer 400 `invalid`
9. WHEN the order is made THEN what was bought SHALL leave the bag, and what was left out SHALL stay; WHEN the answer is lost and the customer tries again, even with another way to pay, THEN no second order SHALL exist

### S2: Pickup in Florianópolis (P1)

**Acceptance Criteria**

10. WHERE the panel has pickup on, the checkout SHALL offer "Retirar em Florianópolis", free, ready within the preparation days, and SHALL ask for no CEP and no address; WHERE it is off, it SHALL not appear
11. IF pickup was turned off meanwhile THEN 409 `no_pickup`, and the page SHALL say so and show the delivery again
12. The order page and the emails of a pickup SHALL say that the place and time are agreed on WhatsApp once it is paid, and SHALL show no delivery address

### S3: Card, at once or in installments (P1)

**Acceptance Criteria**

13. WHEN the customer chooses card at the checkout THEN the order SHALL be made and its page SHALL show the card form for its total; the customer SHALL be able to change between card and Pix there; IF a Pix is open THEN it SHALL be ended at the gateway before the card is charged, and IF it was paid meanwhile THEN the card SHALL not be charged
14. WHERE the payments are simulated, the form SHALL have no field for a card number: it SHALL offer the outcomes "aprovado", "recusado" and "em análise", and 1 to 12 installments; WHERE Mercado Pago's test account and public key are there, the form SHALL be the Card Payment Brick, up to 12 installments; IF a Mercado Pago token is set and the public key is not THEN card SHALL not be offered. The catalog SHALL tell this from the settings alone, without asking the gateway
15. WHEN the card is approved THEN the order SHALL be paid by the same rules as a Pix, and the page and emails SHALL name the card and its installments; WHEN it is refused THEN the page SHALL say why in plain words, keep the units held, and let the customer try again or pay by Pix
    - `insufficient_amount`, `bad_filled_card_data`, `required_call_for_authorize`, `card_disabled`, an unknown reason → each its own sentence, the last a general one
16. The API SHALL accept only a token, a brand, a type (`credit_card`, `debit_card`, `prepaid_card`) and 1 to 12 installments, SHALL never store or log the token or anything else about the card but its installments and the total charged
    - a token of 12 to 19 digits, such as a card number → 400, not stored
17. IF the gateway does not answer the charge THEN the page SHALL say that the payment is being checked and offer no other way to pay meanwhile; the charge SHALL not be sent again, and the page and the job SHALL look it up by its reference; IF the gateway answers 5 minutes later that it does not know it THEN the customer SHALL be able to try again, and the job SHALL go on looking for a day
    - silence, 408, 409, 423, 500 → being checked; 400, 401, 402, 429, `idempotency_validation_failed` → refused
    - the search fails → still being checked, for 24 hours at most
18. WHEN two charges are sent at once, or while one is being checked, THEN one payment SHALL exist, and both answers SHALL show it
19. IF an order has five refused cards THEN the next SHALL get 409 `too_many_cards`, and Pix SHALL remain; IF one address sends more than ten in an hour THEN 429
20. WHILE a card is being checked or is in review, the order SHALL not expire, for 24 hours at most; IF it is approved after that THEN it SHALL be found, by its notice or by the job, and criterion 25 SHALL hold

### S4: Cancel and refund (P1)

**Acceptance Criteria**

21. WHILE an order waits for payment, its page SHALL offer "Cancelar pedido"; WHILE it is paid and 7 days have not passed since, "Cancelar e receber o dinheiro de volta"; after that, the page SHALL send to WhatsApp and the API SHALL answer 409 `not_cancelable`
22. WHEN the customer uses it THEN the page SHALL ask once, saying what happens to the money, and only "Sim, cancelar" SHALL do it
23. WHEN an order that waits is canceled THEN its Pix SHALL be ended at the gateway first, the units SHALL be free, and the page SHALL say that nothing was charged; IF the Pix turns out to be paid THEN the order SHALL be paid and stay so; IF the gateway does not answer THEN nothing SHALL change and the page SHALL say so. WHEN a paid order that is not a test is canceled THEN the units it took SHALL return to the stock, once, with the reason "Venda cancelada"; a test order SHALL leave the stock as it was
    - stock 1, order of 2 paid late, 1 taken → 1 returns
24. WHEN a paid order is canceled THEN order, refund and email SHALL be written together, and the gateway asked for the whole amount; the page SHALL say "Estamos devolvendo" until the gateway's own answer is `refunded`, and then "Dinheiro devolvido"; canceling twice, or at the same time, SHALL make one refund
    - the gateway is silent, or answers `order_already_refunded` or `order_refund_already_in_process` → read again, and end only when it reads `refunded`
25. WHEN a payment arrives for an order that is canceled, already paid by another payment, or expired with a size that has no free units THEN that payment SHALL be refunded by itself; the order that had no units SHALL become canceled, and the customer SHALL be told
    - the same payment read as paid twice → no refund; the duplicate reads refunded → the order stays paid
26. IF a refund is not done after 24 hours THEN the team SHALL get one email, and the job SHALL go on trying, at most an hour apart
27. WHEN the API starts on a database with orders of the last version THEN they SHALL open as before, and every product, stock and setting SHALL stay
28. WHEN the payment that paid an order is refunded at Mercado Pago itself THEN, once its notice arrives, the order SHALL become canceled and refunded, and the stock SHALL stay for the team to count
32. IF the credential of the gateway that made a payment is gone THEN that payment SHALL neither end nor be replaced until it is back, for 24 hours at most; WHEN Mercado Pago's credential arrives THEN simulated orders SHALL still be canceled and returned by the simulation
29. The customer SHALL get one email when an order is canceled, saying whether money comes back, and one when it was returned; the team SHALL get one when a paid order is canceled. Every email SHALL link to WhatsApp with the order's number, and a reply SHALL go to the store's own address

### S5: The rest of the site agrees (P1)

**Acceptance Criteria**

30. WHILE the store sells, `/ajuda`, `/envio-e-trocas`, `/termos` and `/privacidade` SHALL describe the bag, the card, the pickup and the cancellation as they work, and what Mercado Pago's form receives
31. WHEN the bag, the checkout and the order page open at 390 px and at 1280 px THEN they SHALL not scroll sideways, and every control SHALL be reachable by keyboard; the bag SHALL load no Google tag that the visitor did not accept, and the checkout and order pages none at all

## Out of scope

| Excluded | Why |
| --- | --- |
| Orders in the panel, canceling by the team, refund of one item, marking a pickup as handed over | stage 7 of the approved document. Until then the team gets an email for every sale and cancellation |
| Asking for the money back after the candles were sent | the parcel must come back first; it needs the sending of stage 7. Until then the page sends to WhatsApp |
| Discount for Pix, coupons | not asked for |
| 3DS, saved cards | optional at the gateway; revisit with real sales in stage 8 |
| Live mode | stage 8. Before it, a paid order must stop being canceled by itself once it has a label |
| Changing what is in an order | cancel and buy again |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Who pays the interest of the installments | the customer | user delegated; it is a setting of his Mercado Pago account and costs him nothing. Told to him as his to change | y |
| Most installments | 12 | user delegated; the form offers fewer when an installment would be too small | y |
| Where the pickup happens | agreed on WhatsApp | user delegated; the company's address may be his home, so it is not given as a meeting place | y |
| Until when a paid order is canceled by itself | 7 days after the payment | user delegated; nothing is sent in the test store, and the law's period is 7 days | y |
| Most units of one size | 10 | user delegated | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 may Claude settle the choices in Assumptions without asking: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows; criteria 10, 12, 14, 21

## Differences from the source

None - the bag and the checkout have no capture; they follow the approved look and the words of the two documents

## Sources

- https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH, the approved architecture - binding - journey, "O que nunca pode acontecer", stage 5
- https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ, the approved look - binding - "Sacola lateral com quantidade e frete pelo CEP", "Adicionar", "Adicionado"
