# Asking to cancel a paid purchase

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He asked for the change itself on 2026-12-22, quoted in Sources)
**Settled mid-build:** a button that only tells the team - Renato, 2026-12-22, asked "Quer um botão no site que só avise vocês da desistência, sem cancelar nada?": "Sim, e daí um email dizendo que o cancelamento está em progresso, etc. a equipe resolve o cancelamento, mas um botão comunicando a intenção é legal, pro sistema até mudar o status para Em cancelamento, dentro do período legal" - S3. The state is agreed with the panel's thread
**Review:** sent at 8fa6aff. An earlier one, at a435b34, was of S1 and S2 before the owner asked for S3, and found nothing
**Fix pass:** done - an order "Em cancelamento" whose delivery failed no longer promises a new delivery
**Break the plan:** not owed - no write to a third party is added and no door is one-way; a write that existed, the refund a customer could start, goes away

## Problem

A customer of a paid order ends it alone on its page: at once until the preparation starts, and by giving up afterwards. The money moves, or the team is committed to return it, before anyone of the store talked to the customer. The owner does not want that. The request gives no figures.

When this ships, a customer who paid and changed their mind asks for it on the order's page, by email or WhatsApp, sees the order "Em cancelamento", and only the team cancels and returns money.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| A customer's request, from a new page or an old one still open, cancels a paid order or returns its money | the API refuses it: `cancelOrder` ends only what waits for payment, `cancelPaid` needs someone of the team, and `withdraw` only records and tells | 1, 2, 3 |
| A customer is left thinking that they cannot give up, or does not know how | the page, the emails and three help pages name the button, the email, WhatsApp and the 7 days of the law | 5, 6, 8, 9 |
| An order that was paid at the moment of canceling is told as canceled | the answer is a refusal, and the page reads the order again | 2, 4 |

## External behavior

None - no third party is touched in a new way. Ending an unpaid Pix or card stays as it is.

## Shape

It reuses the cancellation of unpaid orders, the legal period in `orders.ts` and the contacts the team typed in "Empresa". The rules, who may cancel and until when the law lets a customer give up, stay in `apps/api/src/store`, where the tests run; the page only shows them.

1. `POST /orders/:number/cancel` -> `cancelOrder` (exists) - ends an order that waits for payment, refuses any other
2. `cancelPaid` (exists) - only for someone of the team
3. `readOrder` (exists) - tells whether the order can be canceled by the customer, and whether the period to give up lasts
4. `EndOrder` (exists) - the cancel button of an unpaid order, or the ways to ask for it on a paid one
5. out: `GiveUpContact` (new) - the store's email and WhatsApp, which the help pages show too
6. `POST /orders/:number/withdraw` -> `withdraw` (exists) - records the request of a paid order within the period, and writes the emails to the customer and the team

```mermaid
flowchart LR
    page[EndOrder] -->|1. unpaid| cancel[cancelOrder]
    page -->|4. paid| contact[GiveUpContact]
    contact -->|5. email or WhatsApp, then the panel| paid[cancelPaid]
    page -->|6. paid| withdraw[withdraw]
    withdraw -->|the panel| paid
    read[readOrder] -->|3. canCancel, canWithdraw| page
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `Order.canCancel` meant "alone, paid or not", now means "not paid yet". `Order.canWithdraw` meant "too late to cancel alone", now holds from the payment on. Both are read only by `end-order.tsx`. A paid order whose withdrawal is open is "Em cancelamento" |
| stored data | nothing to migrate. orders that already gave up show as "Em cancelamento" |
| readers | the order's page, the customer's list of orders (`AccountOrder.gaveUp`), the emails of payment, delivery, request and "continua valendo", `/ajuda`, `/envio-e-trocas`, `/termos` |
| shared code | `cancelPaid` requires `team` - callers: `cancelByTeam`; `cancelOrder` loses `paid` - caller: `routes.ts`; `isLoose` and the reason `asked` go away - callers: `progress.ts`, `orders.ts`, `announce.ts`; `announce.gaveUp` splits the team's notice into `gaveUpNotice`, and both and `kept` are called once per event - callers: `withdraw`, `keepOrder` |

```mermaid
erDiagram
    ORDERS ||--o{ PAYMENTS : "is paid by"
```

New: nothing.

```mermaid
stateDiagram-v2
    awaiting_payment --> canceled : customer or team
    awaiting_payment --> paid : payment
    paid --> em_cancelamento : customer asks
    em_cancelamento --> paid : team, the customer keeps it
    em_cancelamento --> canceled : team
    paid --> canceled : team
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/orders/:number/cancel` | `X-Order-Key` | `Order` | 200, 404 `not_found`, 409 `not_cancelable`, 409 `card_checking`, 503 | whoever has the order's key |
| `POST /api/orders/:number/withdraw` | `X-Order-Key` | `Order` | 200, 404 `not_found`, 409 `not_withdrawable` | whoever has the order's key |
| `GET /api/account/orders` | - | `gaveUp` in each order | 200, 401 | the signed-in customer |

## Landing

None - the routes serve only this site's own page, and "Em cancelamento" is read from columns that exist.

## Criteria

### S1: only the team ends a paid order (P1)

A customer of a paid order is told how to ask for the cancellation, and nothing they send does it.

**Acceptance Criteria**

1. IF the customer asks to cancel a paid order THEN the API SHALL answer 409 `not_cancelable`, and leave the order, its refunds and its emails as they were
   - paid a minute ago → 409; preparing, sent, delivered → 409; the body `{ "paid": true }` of an older page → 409
2. IF an order that waits is paid at the moment of canceling THEN the API SHALL answer 409 `not_cancelable` and the order stays paid
3. WHEN the customer asks to cancel a paid order THEN no refund SHALL be written or asked of the gateway, and the order stays paid
4. WHEN the customer cancels an unpaid order THEN it SHALL end as today, with the question first and "Nada foi cobrado"; IF it was refused THEN the page SHALL show that the order was not canceled and its state of now
5. WHILE a paid order can be given up, its page SHALL show the store's email, which opens a message with the order's number as subject, and a WhatsApp link with the number written, and no button that cancels at once
   - not delivered → "até 7 dias depois de receber"; delivered on 10 December → "até 17/12/2026"
6. The API SHALL send `canWithdraw` true for a paid order until the end of the 7th day after the delivery, in São Paulo, and false after it, or once the withdrawal is recorded
7. After the period the page SHALL say that the period ended and offer WhatsApp

### S2: the emails and the pages say the same (P1)

8. The emails of payment and of delivery SHALL say to use the order's page, answer the email or use WhatsApp to give up, with the 7 days or the last day; the one of "continua valendo" SHALL give the same ways
9. WHILE the store sells, `/ajuda`, `/envio-e-trocas` and `/termos` SHALL say that an unpaid order is canceled on its page, and that a paid one is asked for on its page, by email or WhatsApp, until 7 days after receiving, with the money returned

### S3: a button that only tells the team (P1)

10. WHILE a paid order is within the period, at any stage, its page SHALL have "Pedir o cancelamento", which asks once; WHEN the customer says yes THEN the page SHALL show "Em cancelamento" and that the team is taking care of it, and no promise to prepare or send
11. WHEN a request is recorded THEN the customer SHALL get, once, an email "Cancelamento em andamento" that does not say how much goes back, and the team one with the way to the panel
   - two requests at once → one of each; kept by the team and asked again → one more of each
12. IF the order is not paid, or its period ended THEN the API SHALL answer 409 `not_withdrawable`
13. WHILE it is "Em cancelamento", the customer's list of orders SHALL say so

## Out of scope

| Excluded | Why |
| --- | --- |
| Canceling and refunding in the panel with who pays what, recording there a request that came by email or WhatsApp, the panel's own name for the state, and the amounts in the refund texts | thread "Cancelar e estornar pelo painel" |
| Who pays the return freight, and the returned candles | waits for the owner, `docs/dev/copy-todo.md` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Whether an unpaid order is included | the customer still cancels it on its page | "desistência" is of a purchase, no money moved, and it frees the candles; standing mandate | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 A button that only tells the team: "Sim, e daí um email dizendo que o cancelamento está em progresso, etc. a equipe resolve o cancelamento, mas um botão comunicando a intenção é legal, pro sistema até mudar o status para Em cancelamento, dentro do período legal" - criteria 3, 10, 11, 12, 13
- Standing mandate, for what the request leaves open: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions

## Differences from the source

None - no source draws this

## Sources

- Renato, 2026-12-22, project thread - binding - "tire a opção de desistência pelo usuário, faça ele mandar um email ou falar no whatsapp. E daí, do lado do painel com as compras, a gente poder cancelar e estornar, com as opções de quem paga o quê." The second sentence belongs to the other thread
- Decreto 7.962/2013, art. 5 - non-binding - user: "tire a opção de desistência pelo usuário" - the law lets the customer give up by the same tool used to buy; the owner was told, and answered with S3
