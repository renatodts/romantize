# Integration with superbaileys, the store's side

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He did answer the discovery document and asked for "o nosso lado pronto" on 2026-12-22. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** 2026-12-22 - the outcome of the discovery in superbaileys changes the contract (Answers, Q9 to Q11): criteria 30 to 37 replace 5, 26 and 29 where they differ - user: "Traga as respostas e prossiga no dev:"; "Pode implementar. Um esclarecimento: se uma venda com received: true passar por sale.lost e voltar como sale.won, os itens que já estavam no último sale.won aceito mantêm o preço daquela versão. O prazo do link é novo, mas o preço não, porque o cliente já pagou."
**Review:** sent at c6074ee
**Fix pass:** done - six findings, each with a test: erasing an account touches only its own person's sales, one being paid included; "Tentar de novo" takes what had been simulated; nothing else is paid once a sale is lost or received during a card's review; a NUL character no longer stops the reading; the sale page asks for the shipping again when the terms change
**Break the plan:** round 1 - critical: 3 - (1) a later message erased the team's "Já recebi": its own column, which no message clears; (2) a change refused during a payment was lost for good: it is kept and applied when the payment ends without paying; (3) a received sale could be lost or erased with nobody told to return the money: it waits for the team as money to return, and an erased account does not cancel it. High, all changed too: prices are kept with the sale for 30 days; the amount received has to match; a received sale passes a paused store; `forget-test-orders` clears the point, the changes and test sales; the integration has its own timer and limits; the trigger only looks at what the message carries and takes no lock; erasing follows the sales of the person. Left as it is: a contact that superbaileys sends for the first time after an account was erased is stored, because the store keeps nothing to recognize it by

## Problem

Renato sells by WhatsApp in superbaileys, his own CRM. A lead won there does not exist in the store: someone types the order again, no stock is counted, and there is no payment link. A purchase made on the site does not reach the CRM. A buyer's contact lives in two places that disagree. The source gives no number for the cost.

When this ships, superbaileys can tell the store that a sale was won and gets a link at once. The customer opens it, completes what is missing and pays, or only confirms when the money was already received. Each later change of any order goes back to superbaileys, and the store keeps a current copy of its contacts. The team follows all this in the panel. Superbaileys has no such layer yet, so everything is proven against a simulated one, and a written contract tells what to build there.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Accept a message nobody signed, or an old one sent again | Standard Webhooks signature over id, time and raw body, compared in constant time; 5 minutes of tolerance; without a secret the door is shut | 1 |
| Make two orders of one won sale | `won_sales.external_id` is unique; creating an order locks the sale; a partial unique index allows one live order for each sale (door 2) | 4, 9 |
| Let an old message undo a newer one | each record has a version, and only a higher one is applied, in the statement that writes it (door 1) | 3 |
| Sell almost for free through a wrong number in a message | a discount above half of the candles is refused; the prices come from the catalog when the version arrives, are kept with it, and hold for 30 days | 5, 29 |
| Charge someone who already paid | the order of a received sale is born paid, and no gateway is asked for it; what the team marked is in its own column, which no message clears; marking ends an open Pix first | 10, 11, 22 |
| Keep money of a sale that will not happen, with nobody told | a received sale that is lost waits as money to return until a person ends it; erasing an account does not touch a received sale | 12, 21 |
| Take the money of two orders of one sale | a late payment of an expired order goes back by itself when another order of the sale is live | 9 |
| Say that money was returned when nobody returned it | a refund of money received outside is only ended by a person of the team, and no job touches it | 13 |
| Send customers' data to the wrong place | only an `https` address from the settings, no redirect followed; a copy of the store away from romantize.com sends nothing real; the CPF and the address never leave; the payload has no order key | 15, 17 |
| Loop | the store never sends contacts or sales, and superbaileys never sends orders: one owner for each record | 16 |
| Miss a message for good | each side can read again what changed after a point: `GET /orders?after=` here, a list of changes in superbaileys that the store reads every 10 minutes and applies through the same door as a message; what cannot be applied during a payment is kept, not refused | 20, 22, 27 |
| Lose a change of an order | a trigger writes it in the same transaction (door 3); it is sent until accepted, and after 3 days it stops where the team sees it | 15, 18 |
| Hold back the store's own work because superbaileys is down, slow or wrong | the integration has its own timer, apart from the jobs of the store; one minute at most each round; it stops at a silence, and when the point of the feed does not move | 18, 27 |
| Keep what a customer asked to erase | erasing a confirmed account blanks the contacts and the unpaid sales with its email, and the contacts named by its sales; both are marked, so that a later message does not bring them back | 21 |
| Change what the store already does | new columns have a default; new tables; the constraint of the total only gets wider | 24 |

## External behavior

Superbaileys does not have this layer. The store sets the contract, so nothing here relies on how it behaves beyond HTTP.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| The signature is base64 HMAC-SHA256 of `id.timestamp.body`, with the key after `whsec_`, in the headers `webhook-id`, `webhook-timestamp`, `webhook-signature`, which may hold several | test | [Standard Webhooks 1.0.0](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md), read 2026-12-22; the tests sign and verify with its official library `standardwebhooks` |
| A 2xx is the only success; anything else is sent again with the same id | doc | same page, "Delivery success and failure" |
| Mercado Pago has no part in money received outside | test | the tests assert that no request reaches the gateway |

## Shape

This reuses the purchase, the stock, the emails, the refunds, the jobs and the panel's guard. The rules run in `apps/api/src/integration` and `apps/api/src/store`, covered by Vitest; gestures run in Playwright.

1. superbaileys -> `POST /api/integration/events` -> `integration/routes.ts` (new) - checks the signature, records the message
2. `integration/inbox.ts` (new) - chooses by `type`: contact or sale, applies by version, persists `Contact` (door 1) or `WonSale` (door 2)
3. `store/sales.ts` (new) - says what a sale is now, its link and what it waits for; the answer goes back in the same response
4. the customer opens `/venda/<id>#<key>` -> `GET /api/sales/:id` -> `sales.ts`; the page is `sale-page.tsx` (new), made of the parts that it shares with the checkout
5. `POST /api/sales/:id/order` -> `purchase.ts` (exists) - makes the order with the discount and the agreed shipping; a received one goes through `payments.ts` (exists) as paid
6. any change of an order, parcel or refund -> trigger -> `OrderChange` (door 3) -> `integration/work.ts` (new, its own timer) -> `integration/outbox.ts` (new) -> superbaileys
7. superbaileys -> `integration/routes.ts` (new) - reads products to map candles, and orders and sales to check what it may have lost
8. every 10 minutes, `integration/work.ts` (new) -> `integration/feed.ts` (new) -> superbaileys: what changed after the last point; each change goes through `inbox.ts`, then the point moves
9. the team opens two new pages of the panel, which read and act through the same modules

```mermaid
sequenceDiagram
    participant S as superbaileys
    participant I as integration/routes.ts, inbox.ts
    participant W as store/sales.ts, purchase.ts, payments.ts
    participant D as Postgres
    participant C as Customer, sale-page.tsx
    participant J as integration/work.ts, integration/outbox.ts, integration/feed.ts
    S->>I: 1. sale.won, signed
    I->>D: 2. apply if newer
    I-->>S: 3. state and link
    C->>W: 4. what was agreed
    C->>W: 5. data, shipping, confirm
    W->>D: 5. order
    D->>D: 6. trigger, OrderChange
    J->>S: 6. order.changed, signed, until 2xx
    S->>I: 7. reads, to check
    J->>S: 8. what changed after the last point?
    S-->>J: 8. changes, applied as messages
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a total was items plus shipping, now minus a discount too; a payment was `pix` or `card`, now also `outside` - `paidWith`, `refundTime` in `format.ts`, `order-page.tsx`, `end-order.tsx`, the admin `order-page.tsx` and `order-steps.tsx`, `emails.ts` |
| stored data | discount 0 for all existing orders; each existing order gets a change to send, so the first round tells superbaileys of all of them, 20 at a time |
| readers | order page, emails and team pages show discount and money received outside; `/privacidade` says that the customer service system receives the order |
| shared code | `createOrder` takes a sale - callers `store/routes.ts`; `markPaid` splits so that `purchase.ts` can pay an order; `returnMoney` leaves out `outside` - callers `jobs.ts`, `cancel.ts`; `main.ts` starts and stops the timer of the integration; `eraseAccount` blanks contacts; `eraseTestOrders` and `countTestOrders` take in test sales, contacts, changes, messages and the point of the feed; `waits` in `team-orders.ts` counts a refund to be made by hand; `useShipping` takes where to ask - callers `bag-contents.tsx`, `checkout-page.tsx` |

```mermaid
erDiagram
    Contact |o--o{ WonSale : "is named by"
    WonSale |o--o{ Order : "becomes"
    Order ||--o| OrderChange : "is told by"
    Message }o--|| WonSale : "is about"
```

New: Contact, WonSale, OrderChange, Message. One-way constraints: `won_sales.external_id` unique; one live order for each sale (door 2).

```mermaid
stateDiagram-v2
    [*] --> waiting : sale.won
    waiting --> paying : customer confirms, not received
    paying --> waiting : order expired or canceled unpaid
    paying --> ordered : paid
    waiting --> ordered : customer confirms, received
    waiting --> canceled : sale.lost
    paying --> canceled : sale.lost, the payment ends first
    canceled --> waiting : sale.won with a higher version, unless erased
```

`ordered` does not go back: a paid order that is canceled later stays the order of its sale. The state is read from the sale and its last order, never stored.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/integration/events` | `type`, `timestamp`, `data` with `id` and `version` | `applied`, and `sale` for a sale | `200`, `400 invalid`, `401 not_signed`, `413`, `429`, `503 integration_off` | superbaileys, signed |
| `GET /api/integration/info` | nothing | `contract`, `name`, `test`, `currency`, `limits` | `200`, `401`, `503` | who has the read key |
| `GET /api/integration/products` | nothing | `products[]` with `variantId`, `name`, `variant`, `priceCents`, `status`, `available` | `200`, `401`, `503` | who has the read key |
| `GET /api/integration/orders` | `after` (a version) | `orders[]`, `next` | `200`, `401`, `503` | who has the read key |
| `GET /api/integration/sales/:externalId` | nothing | the sale | `200`, `401`, `404`, `503` | who has the read key |
| `GET /api/sales/:id` | header `x-sale-key` | items, discount, received, name, WhatsApp, email | `200`, `404`, `429` | who has the link |
| `POST /api/sales/:id/quotes` | `cep` | as `/shipping/quotes` | as `/shipping/quotes`, `404` | who has the link |
| `POST /api/sales/:id/order` | as `/orders`, without items | the way to the order | `201`, `400`, `404`, `409`, `429`, `503` | who has the link |
| `GET /api/admin/sales` | `show` | `sales[]` | `200`, `401`, `403` | the team |
| `POST /api/admin/sales/:id/{received,returned}` | nothing | the sale | `200`, `401`, `403`, `404`, `409 not_now` | the team |
| `GET /api/admin/integration` | nothing | what is on, last messages, what waits, what stopped, contacts | `200`, `401`, `403` | the team |
| `POST /api/admin/integration/{retry,simulate}` | nothing | the same | `200`, `401`, `403`, `404` | the team |
| `GET /api/admin/contacts` | `q`, `after` | `contacts[]`, `more` | `200`, `401`, `403` | the team |
| `POST /api/admin/orders/:number/refunded` | nothing | the order for the team | `200`, `401`, `403`, `404`, `409 not_now` | the team |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Contacts and versions | `contacts (external_id text PRIMARY KEY, version bigint, name, whatsapp, email, test, deleted_at, erased_at, updated_at)`; a message carries `data.version`, a whole number that grows with each change of that record | the time of the change - two changes in one instant tie, and clocks of two servers disagree |
| 2. Won sales | `won_sales (id uuid, external_id text UNIQUE, version bigint, test, access_key, contact_id text, name, whatsapp, email, items jsonb, discount_cents, shipping_cents, received, received_by_team_at, returned_at, lost_at, erased_at, next jsonb, late text, agreed_at, created_at, updated_at)`, with the name, size and price of each item in `items`, in `next` a version that waits for a payment to end, and in `latest jsonb` (S5) the terms of the last `sale.won` while they are not the ones in the row, neither with the contact, which applies at once; `orders.sale_id uuid`; unique `(sale_id)` where status is `awaiting_payment` or `paid`; `orders.discount_cents NOT NULL DEFAULT 0`, total = items + shipping - discount; `payments.method` takes `outside` | a draft row in `orders` - every column there is required for a real purchase, and every reader would have to leave drafts out |
| 3. Changes of orders | trigger on `orders`, `shipments`, `refunds`, only for what the message carries -> `order_changes (version bigint PRIMARY KEY from a sequence, order_id, at)`, only added to and with no foreign key, so it takes no lock; `order_sends (order_id PRIMARY KEY, version, attempts, next_at, failing_since, stopped_at, problem)` for what was sent; a reader takes a `SHARE` lock on `order_changes` first, so no change is still being written behind it | writing it in each function - nine paths change an order today, and the one that forgets loses a change |
| 4. The contract | Standard Webhooks both ways: `contact.changed`, `contact.deleted`, `sale.won`, `sale.lost` in; `order.changed` out, with the whole order each time | only the difference in each message - one lost message would leave the two sides apart for good |
| 5. Settings | API variables `INTEGRATION_RECEIVE_SECRET`, `INTEGRATION_READ_KEY`, `INTEGRATION_URL`, `INTEGRATION_SEND_SECRET`, `INTEGRATION_FEED_URL`, `INTEGRATION_FEED_KEY` | keys typed in the panel - whoever opens the panel would read them |
| 7. Reading again | `GET <INTEGRATION_FEED_URL>?after=<point>` with `Authorization: Bearer`, answers `{changes: [{type, timestamp, data}], next}`; `next` is text that only superbaileys understands, kept in `integration_state`; the first call has no `after` | superbaileys sending everything again from time to time - the store could not know that something is missing, and each round would grow with the contacts |
| 6. The link of a sale | `/venda/<id>#<key>`; the key goes in `X-Sale-Key` | none - it follows AD-026 |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A won sale becomes an order that the customer pays (P1)

**Acceptance Criteria**

1. IF a message has no valid signature, or its time is more than 5 minutes away THEN the API SHALL answer 401 and store nothing; IF no secret is set THEN 503
2. WHEN a valid `sale.won` arrives THEN the answer SHALL be 200 with the state `waiting` and a link that opens the sale
3. IF the version is not higher than the stored one THEN nothing SHALL change, and the answer SHALL be 200 with `applied: false` and the current state
   - 5 then 4 → the content of 5; 5 then 5 with other content → the first; `sale.lost` 6 before `sale.won` 5 → lost
4. WHEN the same sale arrives many times, or twice at once, THEN one sale SHALL exist, with one link
5. IF a size does not exist, a quantity is not 1 to 10, an item repeats, the discount is above half of the candles, the amount received is not candles - discount + agreed shipping, or a field has the wrong type THEN 400 SHALL name the field, and nothing SHALL be stored
   - discount 3250 of 6500 → accepted; 3251 → `data.discountCents`
6. WHEN the customer opens the link THEN the page SHALL show the candles, the agreed discount and the total, with name, WhatsApp and email filled in where known, and ask for the CPF, how to receive and how to pay; a wrong key SHALL answer 404
7. WHEN the message has `shippingCents` THEN only the cheapest carrier SHALL be offered, at that price; a pickup stays free, except when that shipping was already received
8. WHEN they confirm THEN an order SHALL exist with the discount, held units and a Pix or card for the total, and its page, emails and team page SHALL show the discount
9. WHILE an order of the sale waits for payment or is paid THEN another confirmation SHALL answer the way to that same order; WHEN it expires or is canceled unpaid THEN the link SHALL work again; IF the old Pix is paid after a new order exists THEN its money SHALL go back
19. IF a candle ended, left the site, or the store is paused THEN the sale SHALL be stored all the same, the link SHALL say that it cannot be bought now, and the team SHALL see why; a received sale SHALL go on, unless a size of it no longer exists
22. IF a newer version arrives while an order of the sale waits for payment THEN it SHALL be kept, the answer SHALL be 200 with `pending`, and it SHALL be applied when that order ends unpaid; WHEN it says lost or received THEN an open Pix SHALL be ended first and it SHALL apply at once, unless a card is in review; IF the order was paid THEN it SHALL not change, and the team SHALL get one email and see `changed_after_order`
29. WHEN 30 days pass from the last version THEN the link of a sale that was not received SHALL say that it expired, and a new version SHALL renew it with the prices of then; a price changed in the panel meanwhile SHALL not change the sale

### S2: Money received outside, and a sale that is lost (P1)

**Acceptance Criteria**

10. WHEN a received sale is confirmed by whoever has the link THEN the order SHALL be born paid as "Recebido fora da loja", take its units, send the emails of a paid order, and ask no gateway; missing units SHALL not stop it, and SHALL warn the team as today; only the cheapest carrier, or a pickup, SHALL be offered, at the agreed shipping or none
11. WHEN the team presses "Já recebi o pagamento" on a sale THEN it SHALL ask once and mark it, with who did it in the log, ending an open Pix first; IF a card is in review or the order was paid THEN 409 `not_now`; a later message with `received: false` SHALL not undo it
12. WHEN `sale.lost` arrives THEN a waiting sale SHALL be canceled and its link SHALL say so; IF its money was received and there is no order THEN it SHALL show `refund_due` and the team SHALL get one email, until someone presses "Já devolvi o dinheiro"; IF it was paid THEN the order SHALL stay, as criterion 22 says
13. WHEN an order received outside is canceled THEN no gateway SHALL be asked; the customer's page and email SHALL say that the team arranges the return of the money; the order SHALL stay in "Para cuidar" until someone presses "Já devolvi o dinheiro", which ends it and tells the customer

### S3: Superbaileys knows every order (P1)

**Acceptance Criteria**

15. WHEN what the message says of an order changes - payment, stage, parcel, cancellation, refund - THEN one signed `order.changed` SHALL leave in the next round, with the whole order as it is then, its version and its sale, and without CPF, address or key; several changes together SHALL make one message; a check of a parcel or a new try of a refund, which change nothing in it, SHALL send nothing
16. The store SHALL send no message about a contact or a sale
17. IF the address is not `https`, or a real store runs away from romantize.com, THEN nothing SHALL be sent; a redirect SHALL count as a failure; a store in test without an address SHALL record the message as simulated
18. IF the answer is not 2xx within 15 seconds THEN it SHALL be tried again after 1, 2, 4... minutes up to an hour, with the same id for the same version; the round SHALL stop at a silence, a 429 or a 5xx, and go on past any other refusal; after 3 days it SHALL stop, the team SHALL get one email, and "Tentar de novo" SHALL start it again; a new change of that order SHALL start it again too
20. WHEN superbaileys reads orders after a version THEN it SHALL get those changed since, oldest first, 100 at a time, and none SHALL be skipped by a change still being written

### S4: Contacts, the panel and the contract (P1)

**Acceptance Criteria**

14. WHEN `contact.changed` or `contact.deleted` arrives THEN the copy SHALL follow it by version; a WhatsApp or email that is not one SHALL be kept empty and the rest stored; a deleted one SHALL keep only its id and version
21. WHEN a customer whose email is confirmed erases the account THEN contacts with that email, contacts named by sales with it, and its sales with no order and no money received SHALL lose name, WhatsApp and email; those sales SHALL be canceled; later messages about any of them SHALL answer 200 with `applied: false`
23. WHEN the team opens "Vendas do WhatsApp" THEN each sale SHALL show customer, candles, total, state and what it waits for, with "Copiar o link", "Enviar pelo WhatsApp" and "Preencher pela equipe"; "Integração" SHALL show what is on, the last message in and out, what waits, what stopped and why, and the contacts, with a search; in test, "Simular uma venda" SHALL bring one through the same door
24. WHEN the API starts on a database of the last version THEN every order SHALL open as before; WHEN the test orders are erased THEN no test sale, contact, message, change or point of the feed SHALL be left
25. WHEN the new pages open at 390 px and 1280 px THEN they SHALL not scroll sideways, and every control SHALL be reachable by keyboard
26. The page `docs/integration.md` SHALL tell whoever builds the other side each message, field, answer, retry and order rule, with an example that the tests send as written

27. WHEN the feed has an address THEN every 10 minutes the store SHALL ask for what changed after its last point, apply each change as if it had come as a message, and only then move the point; a change it cannot take SHALL be recorded with why and not hold back the others; IF the answer fails THEN the point SHALL stay; without an address nothing SHALL be asked
    - a `sale.won` that never arrived → the sale exists after the next round; one already applied → nothing changes; 2 pages → both read; a point that does not move, or 20 pages → the rest waits for the next round
28. The store SHALL keep each message in and out listed for 30 days with its id, type, record, time, result and why it failed, and without personal data

### S5: The contract as superbaileys needs it (P1)

**Acceptance Criteria**

30. The messages of the integration SHALL call a size `variantId` and its label `variant`, in `sale.won`, `/products`, `order.changed` and the field of a 400 (`data.items.0.variantId`), and what a product's `sale` was SHALL be `status`; the `sale` object of the answers SHALL stay, and nothing outside the integration SHALL be renamed
31. WHEN `/info` is read with the read key THEN it SHALL answer `contract` "1", the name, `test`, `BRL` and the limits, each one from the constant that validates a sale: 20 items, 10 of each, 50% of discount, 30 days
32. WHEN a newer version changes only `contact`, before or after the payment, THEN the version and the contact SHALL be kept and nothing else: price, link, deadline and order stay, no limit is checked, and `changed_after_order` SHALL not be marked
33. WHEN a newer version changes nothing THEN the version SHALL be kept and the link SHALL be the same; IF the link expired and `contact.id` is the same THEN the prices and the 30 days SHALL be renewed
34. WHEN `items` (in any order), `discountCents`, `shippingCents`, `received` or `receivedCents` changes THEN before the payment the prices and the 30 days SHALL be renewed; after it the order SHALL stay and `changed_after_order` SHALL be marked; IF a later version says again what was paid THEN the mark SHALL go
35. WHEN a sale comes with `received: true` THEN each size of the last accepted `sale.won` SHALL keep its unit price of that version, also with another quantity, an expired link, or when `received` was `false` in it; only a new size SHALL take the price of now; `receivedCents` SHALL be checked with those prices
36. WHEN `sale.lost` is followed by a newer `sale.won` THEN the sale SHALL be valid again with 30 new days and the prices of now; IF it is received THEN criterion 35 SHALL hold for the prices of the last `sale.won`
37. WHEN a sale names a contact that never came, or `name`, `whatsapp` or `email` is `null`, THEN it SHALL be accepted; WHEN a contact-only version arrives while somebody completes the sale THEN their confirmation SHALL still work

## Out of scope

| Excluded | Why |
| --- | --- |
| Any change in superbaileys | Renato builds that side |
| Stock and prices sent out by themselves | read at `/products`; a later step if he wants them |
| Different prices for each item, or a discount above half | a wrong number would cost too much; the limit is one constant |
| Making the store a plugin | Renato has not decided; the rules here hold in both cases |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Where a field of a lead becomes a field of the message | in superbaileys; the store has a fixed list | user delegated; one place to configure | y |
| Whether a waiting sale holds stock | no, until the customer confirms | user delegated; row 4 of the document, which holds unless he says otherwise | y |
| What happens to a sale lost after it was paid | a person decides | user delegated; row 5 of the document | y |
| Whether the CPF goes to superbaileys | no | user delegated; row 7 of the document | y |
| How the team completes data | opens the same link | user delegated; one form, one set of rules | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 do site orders go to the ERP: "Sim, faz sentido. Ter uma sincronia duplex. Só precisamos evitar de ficar indo e vindo, em loop." - criteria 15, 16
- Q2 how a won sale is paid: "Precisamos ter uma forma de processar isso, algo como: uma API pra bater do ERP no nosso painel pra processar uma compra ganha, com os parâmetros enviados de forma personalizada -> configuramos os parâmetros/campos em algum lugar no superbaileys? tô pensando, me ajude a pensar" - criteria 2, 5, 8, 10; Assumptions
- Q3 who completes missing data: "Sim, o próprio cliente, com opção de ser pela equipe. Tô pensando a sério em como integrar esses dois sistemas, ou se o nosso painel não deveria ser um superplugin pro superbaileys, sabe? pra usar algo nativo dele. sei lá, oq vc sugere? ambos os projetos eu consigo desenvolver." - criteria 6, 23; Out of scope
- Q4 which system: "Sim, é o superbaileys! Ele ainda não tem a camada de integração, vou fazer. Porém, queria deixar o nosso lado pronto." - criterion 26; Out of scope
- Q5 failures: "Gostei mas e o no caso de falhas, desordem de eventos, etc?" and "tem algum padrão ou protocolo na indústria pra isso? tem que ter" - criteria 1, 3, 4, 18, 20; door 4
- Q7 a lost message: "se a loja só recebe o número maior no sequencer, como saber os eventos perdidos no meio? algum endpoint pra reler? e ver o eventos" - criteria 20, 27, 28; door 7
- Q8 not sending back: "mas como nao devolve, tem que atualizar sistemas subsequentes, nao?" - criterion 16; whoever receives updates its own side and does not tell the origin
- Q6 may Claude settle the rest: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions, all rows

- Q9 the contract after the discovery in superbaileys, 2026-12-22: the text `prompt-romantize.md`, "O contrato entre os dois já existe [...] eu aprovei as mudanças abaixo. [...] Onde este texto e o contrato anterior divergirem, vale este." - criteria 30 to 37
- Q10 the answers that Claude gave, with where the contact and the renewal meet, and the mark that goes away: "Pode implementar." - criteria 32 to 34, 37
- Q11 a received sale that is lost and won again: "os itens que já estavam no último sale.won aceito mantêm o preço daquela versão. O prazo do link é novo, mas o preço não, porque o cliente já pagou. Inclua um teste disso e me avise se não couber." - criterion 36

## Differences from the source

None - no capture came with the request

## Sources

- https://claude.ai/artifact/CX72ma8VBUyeWUWtHDLxZf, the discovery document - binding - who owns each piece of data, the two ways of a won sale, the decisions
- The request, 2026-12-22: "Vou precisar integrar as compras com meu sistema ERP/CRM. Ele tem API e Webhook. Crie uma camada de integração para o sistema enviar os dado pra cá e termos sempre no nosso ambiente os dados mais atualizados. Lá é mais pra gerenciar whatsapp, contatos, e tem opção de vendas também (mas começa como lead e depois converte. ao converter lá, dá pra criar um pedido aqui via webhook ou API)."
