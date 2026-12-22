# Cancel and refund in the panel, choosing who pays what

**Approved**: not given. The owner has not read this plan. It is built under his standing mandate to work on his own (2026-12-21, quoted in Sources), after he asked for the feature itself. The mandate does not cover the live site, credentials or real charges
**Settled mid-build:** 2026-12-22, asked if he wanted a button that only tells the team: "Sim, e daí um email dizendo que o cancelamento está em progresso, etc. a equipe resolve o cancelamento, mas um botão comunicando a intenção é legal, pro sistema até mudar o status para Em cancelamento, dentro do período legal". The button and its email are built in "Trocar desistência por email e WhatsApp"; here, criteria 15 to 18
**Review:** sent at 076a045
**Fix pass:** done - the dialog says when the customer asked, instead of a last day that a kept order had made old; the email about the rest of the money tells only that rest; the email about a repeated payment explains nothing that was taken from the other; the interest that does not go back is named wherever the costs are; and a refund left to a person is in "Para cuidar", from the notes
**Break the plan:** round 1 - critical: 1, high: 5 - an answer that a refund is already in process was not told apart from a refusal, and a new key would have returned a part twice; now only a clear refusal changes the key (6, 7). A part that someone returned by hand never ended the refund, and could be taken for ours: now a person says so in the panel (8). The team is told when the store stops asking (6, 9). The amount is no longer said to come from the gateway, which does not promise it (5). The note about the law always shows when something is kept, with the last day (11). Each recording of a withdrawal sends its own email (15)

## Problem

When the team cancels a paid order in the panel, everything the customer paid goes back, always. When the customer should bear the delivery or the way back, the team has no way to say so: it returns too much, or does it by hand at Mercado Pago, where the panel then waits forever for a refund that never looks complete. From this change on customers no longer give up on the site; they write by email or WhatsApp, and nothing in the panel can record that they did, although the law counts 7 days and asks the store to confirm at once. The source gives no number for the cost.

When this ships, whoever cancels a paid order in `/admin/pedidos` chooses who pays the delivery and who pays the way back, sees the exact amount before confirming, and is warned when the law gives the customer everything. The customer reads how much comes back and why. A withdrawal that came by email or WhatsApp is recorded with its date.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Return a part of the money twice | the gateway is read before each request; a request that may have worked is repeated only with the same key, and only for a day; only a clear refusal changes the key; `refunds.payment_id` is unique | 6, 7 |
| Return more or less than the person agreed to | the page sends the amount it showed; the API works it out again inside the transaction that locks the order, with the same function, and refuses a difference | 3 |
| Return more than was paid, or nothing at all while saying that money goes back | the amount starts from the order's total and must stay above zero | 2 |
| Keep money that the law gives back, without anyone noticing | the default is that the store pays everything; whenever something is kept, the dialog says until which day a message of the customer gives everything back. It does not block: the choice is the owner's request | 1, 11 |
| Tell the customer an amount that is not the one that went back | the page and the emails read the amount stored with the refund. A part that did not come from the store's own request ends it only when a person confirms that amount | 5, 8, 9 |
| Leave a partial refund waiting forever | a partly returned payment ends the refund that was asked for; anything else is handed to a person, by email and in the panel, with a button that ends it | 5, 8 |
| Change what is already saved | the migration only adds columns; a refund without an amount goes on meaning all of the payment | 10 |

## External behavior

No sandbox can be reached: the account is the owner's to create, and this container cannot reach Mercado Pago. Rows marked `doc` are built against a local server that answers in the documented shape. The check with the real sandbox joins the request already made to him, and no real money moves before he opens the store.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `POST /v1/orders/{id}/refund` with `transactions: [{ id, amount }]` returns a part, `amount` as text with two decimals; with an empty body, all of it; without an amount, what was not returned yet | doc | [Refund](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/refund-order/post), read 2026-12-22 |
| The same key again answers 409 `idempotency_key_already_used`. How long a key lasts is not said, so a request that may have worked is not repeated after a day. `order_refund_already_in_process` (400 or 409) and `idempotency_validation_failed` (500) also leave it in doubt | doc | same page |
| 180 days after the approval, and only with enough balance in the account; without it nothing is returned | doc | [Refunds](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/refunds-cancellations), read 2026-12-22 |
| An order partly returned reads `processed` / `partially_refunded`; one returned whole, `refunded` / `refunded` | doc | [Status](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/status/order-status) |
| The payment's id, needed for a part, is `transactions.payments[].id` of the order. Reading an order does not promise a list of refunds; so how much was returned is never read, and nothing depends on it | doc | [Get order](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-api/get-order/get) |
| What happens to the interest of installments in a partial refund is not documented. So the panel offers no choice about it, says so, and a part never passes the order's own total, which is the payment's `amount` | doc | none of the four pages says it |
| The consumer may give up until 7 days after receiving, everything paid goes back, shipping included, and the way back is the store's | doc | Consumer code, art. 49 ([Idec](https://idec.org.br/print/492)); [Decreto 7.962, art. 5](https://www.planalto.gov.br/CCivil_03/_Ato2011-2014/2013/Decreto/D7962.htm); STJ, REsp 1.340.604, read in [the news](https://www.migalhas.com.br/quentes/219859/materia-especial-do-stj-aborda-direito-de-arrependimento) only |

## Shape

This reuses the team's cancellation, the table `refunds` and its job, the email queue and the panel's dialog pieces. The amount is worked out by one function in `packages/core`, used by the dialog and by the API; every other rule runs in `apps/api/src/store`. Both are covered by Vitest, and gestures run in Playwright.

1. "Cancelar e devolver o dinheiro" -> `order-steps.tsx` (exists) - shows the two choices and the amount from `refundOf` (door 2)
2. `POST /api/admin/orders/:number/cancel` -> `cancel.ts` (exists) - locks the order, works the amount out again, refuses a difference, cancels
3. `askRefund` in `payments.ts` (exists) - writes the `Refund` with its amount and what was kept (door 1), in the same transaction as the emails and the history
4. `returnMoney` in `refunds.ts` (exists) - reads the payment, asks `gateways.ts` (exists) for the part, and reads it again
5. `payments.ts` (exists), where answers are recorded - a partly returned payment ends a partial refund that was asked for; the customer's email leaves
6. `readOrder` in `orders.ts` (exists) -> `order-page.tsx` of the store and of the panel - the amount and what was kept
7. "O cliente pediu para cancelar" -> `POST /api/admin/orders/:number/gave-up` -> `progress.ts` (exists) - records the date and confirms to the customer
8. "Já devolvi no Mercado Pago" -> `POST /api/admin/orders/:number/refunded` -> `refunds.ts` - only for a refund handed to a person, and only when the gateway reads partly returned

```mermaid
flowchart TD
    A["1. order-steps.tsx, amount from refundOf"] --> B["2. cancel.ts locks, checks the amount, cancels"]
    B --> C["3. payments.ts askRefund writes the Refund"]
    C --> D["4. refunds.ts returnMoney, and the job later"]
    D <--> E["4. gateways.ts, Mercado Pago or simulated"]
    D --> F["5. payments.ts records the answer, ends the Refund, email"]
    F --> G["6. orders.ts readOrder, order-page.tsx of both"]
    H["7. progress.ts records the withdrawal, email"] --> G
    D --> I["8. refunds.ts hands it to a person, who confirms"] --> F
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a refund meant the whole payment, now it may be a part of it - `refunds.ts`, `orders.ts` and `payments.ts` branch on it |
| stored data | nothing to migrate: no amount means the whole payment, as it did |
| readers | the order's page of the customer and of the panel, the emails of a cancellation and of returned money, the team's email of a late refund |
| shared code | `askRefund(queries, paymentId, part?)` - callers: `payments.ts` (three, whole), `cancel.ts`; `Gateway.refund` gets the amount and the key - callers: `refunds.ts`, and its two gateways and the fake; `GatewayPayment.state` gains `partial` - read in `payments.ts`, `cancel.ts`, `cards.ts`, `tending.ts`, `refunds.ts`; `announce.gaveUp` stops writing to the team, which now records it, and it and `announce.kept` are keyed by the moment of recording |

During a publish, for some seconds, the version before this one also runs the job and would return all of a partial refund that waits. It can only happen on the test address, before there is real money.

```mermaid
erDiagram
    Order ||--o{ Payment : "is paid by"
    Payment ||--o| Refund : "is returned by"
```

New: `nothing` but columns. One-way constraints: a refund of a part has an amount above zero (door 1).

```mermaid
stateDiagram-v2
    [*] --> Waiting : the team cancels
    Waiting --> Asked : the gateway is asked
    Asked --> Waiting : clearly refused, new key
    Asked --> Done : the gateway reads partially_refunded
    Asked --> ByHand : a day in doubt
    Waiting --> ByHand : it reads partially_refunded, and not from our request
    ByHand --> Done : a person confirms, or our request shows up
    Waiting --> Done : all of it was returned there
    Done --> Done : the rest is returned there later, and the amount becomes the whole
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/admin/orders/:number/cancel` | `stage`, and for a paid order `shippingBy`, `returnBy` (`store` or `customer`), `returnPrice` as typed, `refundCents` as shown. Any of them absent means the store pays, and no amount was shown | the order | 200, 400 `invalid` with `returnPrice`, 409 `changed_elsewhere`, `not_now`, `refund_over`, 401 | the team |
| `POST /api/admin/orders/:number/gave-up` | `day`, as `2026-12-22` | the order | 200, 400 `invalid` with `day`, 409 `not_now`, 401 | the team |
| `POST /api/admin/orders/:number/refunded` | nothing | the order | 200, 409 `not_now`, `not_returned`, 503 `unavailable`, 401 | the team |
| `GET /api/admin/orders/:number` | none | also `paidCents`, `refundByHand`, and `order.refund.kept` | 200, 404, 401 | the team |
| `GET /api/orders/:number` | none | `refund.kept: { shippingCents, returnCents, interestCents }` | 200, 404 | whoever has the key |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. The amount of a refund | `refunds.cents integer CHECK (cents > 0)`, null for all of the payment; `kept_shipping_cents`, `kept_return_cents` `integer NOT NULL DEFAULT 0`; `asked_at timestamptz`, `request_key uuid NOT NULL`, `by_hand boolean NOT NULL DEFAULT false`; `simulated_ends.cents integer`. Migration `20261223300000` | one column with who pays, computing the amount on each read: a later change to the rule would change what was already told to a customer |
| 2. The rule of the amount | `refundOf(order, choice)` in `packages/core`: all of what was paid when nothing is kept; otherwise the order's total minus the delivery and the way back that the customer pays | an amount typed by hand: nobody could explain it to the customer afterwards |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A part of the money goes back, and everyone reads the same amount (P1)

The team cancels a paid order with the delivery on the customer, and the customer sees the rest come back.

**Acceptance Criteria**

1. WHEN a paid order is canceled and the store pays everything THEN the system SHALL return the whole payment, with the interest of the installments, asking the gateway with an empty body
   - total 83,90, charged 85,90 in installments → 85,90; a request with only `stage`, from a page opened before this change → the same
2. WHEN the customer pays the delivery, the way back or both THEN the refund SHALL be the order's total minus those costs, and never zero or less
   - total 83,90, delivery 18,90 → 65,00; the way back at 20,00 too → 45,00; the way back at 83,90 → 400 on `returnPrice`; charged 85,90 with the delivery on the customer → 65,00
   - the way back on the customer with no price → nothing is deducted, and the whole payment goes back; a pickup or a free delivery has no delivery to deduct
   - the way back is accepted only for an order that left the store
3. IF the amount sent is not the one the API works out THEN the system SHALL refuse with 409 `changed_elsewhere` and leave the order as it was; also when something is kept and no amount was sent
4. WHEN a part is asked for at Mercado Pago THEN the request SHALL carry the payment's id and the amount as `"65.00"`
5. WHEN the gateway says that a payment was partly returned, and the store's own request may have done it THEN the refund SHALL be done and the customer told once by email how much came back
6. IF a request for a part left a doubt THEN the system SHALL read the payment before asking again, repeat it with the same key, and a day after the first request stop asking, go on reading, and tell the team by email to look at Mercado Pago
   - in doubt: no answer, 408, 409, 423, 5xx, and `order_refund_already_in_process` with any status
7. IF the gateway clearly refused the request THEN the system SHALL ask again later with another key, as when the account had no balance
8. IF a payment reads partly returned and the store's request did not do it THEN a refund of all of it SHALL ask for the rest, and a refund of a part SHALL ask for nothing, tell the team by email at once, and wait for "Já devolvi no Mercado Pago" in the panel, which ends it; that button SHALL answer 409 `not_returned` while the gateway shows nothing returned. IF all of the money went back THEN the refund SHALL become whole, with nothing kept
9. WHEN an order has a refund THEN its page for the customer, the email of the cancellation and the panel SHALL show the amount and each cost that was kept, by name and value; the emails to the team about a refund SHALL say the amount of the part, and whether the store goes on trying
10. WHEN the migration runs over orders already canceled THEN they SHALL read as before, with all of the payment as the amount

### S2: The team chooses who pays, and sees what it means (P1)

11. WHEN someone of the team uses "Cancelar e devolver o dinheiro" THEN the dialog SHALL ask who pays "Frete da entrega" (when the customer paid one) and "Frete da volta" (when the order left the store), each starting at "A loja paga", with a price to type for the way back when it is "O cliente paga", and show the amount changing with each choice; the button that confirms SHALL carry the amount. WHENEVER the customer pays something, the dialog SHALL say that the law returns everything to who gives up until the last day of the period, with that day, or that the period is still open when there was no delivery
12. WHEN the card had interest THEN the dialog SHALL say that it only surely goes back when everything does
13. WHEN the person confirms THEN the page SHALL show the order canceled, the amount under "Velas e valores" with what was kept, and in the history who paid each cost; IF it was refused THEN the dialog SHALL stay open with what was typed and say why
14. The dialog SHALL fit at 390 and 1280 pixels wide without scrolling sideways

### S3: An order being canceled is seen and resolved by the team (P1)

15. WHEN someone of the team uses "O cliente pediu para cancelar", with the day of the message, on a paid order that was not given up THEN the system SHALL record it, send the customer the email that confirms it, show the order in "Para cuidar" and write it in the history; recorded again after "O cliente vai ficar com o pedido", also for the same day, it SHALL send the email again
16. IF the day is in the future, before the payment, or after the last day of the period THEN the system SHALL refuse with 400 on `day`
    - delivered on the 10th: the 17th → accepted; the 18th → refused; not delivered → any day since the payment
17. WHEN the order was already given up or is not paid THEN the system SHALL answer 409 `not_now`, and two at once SHALL record one
18. WHILE a paid order was given up, by the button on the site or by a message, the panel SHALL call it "Em cancelamento" in the list and on its page, say when it was asked for, and keep it in "Para cuidar", until the team cancels it or marks that the customer keeps it

## Out of scope

| Excluded | Why |
| --- | --- |
| The customer's side: buttons, help pages, terms | "Trocar desistência por email e WhatsApp" does it, and merges first |
| Choosing who pays the interest of the installments | Mercado Pago does not document how to return it apart; criterion 12 says so to the team |
| Returning money without canceling the order, or an extra on top of what was paid | not asked for; the gateway returns at most what was paid, so a way back that the customer already paid is settled outside |
| Returning by item, when only some candles come back | not asked for |
| Money received outside the store | the ERP/CRM work adds it, over the refund written here |
| Paying for the label of the way back | not asked for; Melhor Envio's reverse labels were never studied |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Within the legal period | the team may still choose, with a warning | told to the owner on 2026-12-22 with no answer yet; he asked for the choice, and decides each case | n |
| Which costs are "o quê" | the delivery and the way back | they are the two whose payer can differ and whose amount can be deducted | n |
| What starts selected | the store pays | what happens today, and what the law asks in most cases | n |
| Recording a withdrawal | in this work | without it the period and the confirmation the law asks for are lost when the site's button goes away | n |

**Open questions:** none blocks. The four rows above are Claude's choices under the standing mandate, which the owner did not confirm; they are told to him with the delivery, and each can be changed later.

## Answers

- none - no question was asked under the standing mandate; what was told to the owner is in Assumptions

## Differences from the source

None - the product matches the source

## Sources

- Renato, 2026-12-22 - binding - "tire a opção de desistência pelo usuário, faça ele mandar um email ou falar no whatsapp. E daí, do lado do painel com as compras, a gente poder cancelar e estornar, com as opções de quem paga o quê."
- Renato, 2026-12-22 - binding - "lembra de usar a TLC Spec Lean"
- Renato, 2026-12-21 - the standing mandate - "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
