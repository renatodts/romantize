# Giving up a purchase by email or WhatsApp

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He asked for the change itself on 2026-12-22, quoted in Sources)
**Settled mid-build:** none
**Review:** sent at 0fc9fbb
**Fix pass:** pending
**Break the plan:** not owed - no write to a third party is added and no door is one-way; a write that existed, the refund a customer could start, goes away

## Problem

A customer of a paid order ends it alone on its page: at once until the preparation starts, and by giving up afterwards. The money moves, or the team is committed to return it, before anyone of the store talked to the customer. The owner does not want that. The request gives no figures.

When this ships, a customer who paid and changed their mind finds on the order's page, in the emails and in the help pages whom to write to or call, and only the team cancels and returns money.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| A customer's request, from a new page or an old one still open, cancels a paid order or returns its money | the API refuses it: `cancelOrder` ends only what waits for payment, `cancelPaid` needs someone of the team, and the withdrawal route is gone | 1, 2, 3 |
| A customer is left thinking that they cannot give up, or does not know how | the page, two emails and three help pages name the email, WhatsApp and the 7 days of the law | 5, 6, 8, 9 |
| An order that was paid at the moment of canceling is told as canceled | the answer is a refusal, and the page reads the order again | 2, 4 |

## External behavior

None - no third party is touched in a new way. Ending an unpaid Pix or card stays as it is.

## Shape

It reuses the cancellation of unpaid orders, the legal period in `orders.ts` and the contacts the team typed in "Empresa". The rules, who may cancel and until when the law lets a customer give up, stay in `apps/api/src/store`, where the tests run; the page only shows them.

1. `POST /orders/:number/cancel` -> `cancelOrder` (exists) - ends an order that waits for payment, refuses any other
2. `cancelPaid` (exists) - only for someone of the team
3. `readOrder` (exists) - tells whether the order can be canceled by the customer, and whether the period to give up lasts
4. `EndOrder` (exists) - the cancel button of an unpaid order, or how to give up a paid one
5. out: `GiveUpContact` (new) - the store's email and WhatsApp, which the help pages show too

```mermaid
flowchart LR
    page[EndOrder] -->|1. unpaid| cancel[cancelOrder]
    page -->|4. paid| contact[GiveUpContact]
    contact -->|5. email or WhatsApp, then the panel| paid[cancelPaid]
    read[readOrder] -->|3. canCancel, canWithdraw| page
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | `Order.canCancel` meant "alone, paid or not", now means "not paid yet". `Order.canWithdraw` meant "with the button", now means "the period to ask the team lasts". Both are read only by `end-order.tsx` |
| stored data | nothing to migrate. `withdrawal_asked_at` stays: orders that already gave up keep showing it, and the panel's thread will set it |
| readers | the order's page, the emails of payment, delivery and "continua valendo", `/ajuda`, `/envio-e-trocas`, `/termos` |
| shared code | `cancelPaid` requires `team` - callers: `cancelByTeam`; `cancelOrder` loses `paid` - caller: `routes.ts`; `withdraw`, `isLoose` and the reason `asked` go away - callers: `routes.ts`, `progress.ts`, `orders.ts`, `announce.ts` |

```mermaid
erDiagram
    ORDERS ||--o{ PAYMENTS : "is paid by"
```

New: nothing.

```mermaid
stateDiagram-v2
    awaiting_payment --> canceled : customer or team
    awaiting_payment --> paid : payment
    paid --> canceled : team only
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/orders/:number/cancel` | `X-Order-Key` | `Order` | 200, 404 `not_found`, 409 `not_cancelable`, 409 `card_checking`, 503 | whoever has the order's key |
| `POST /api/orders/:number/withdraw` | removed | - | 404 | nobody |

## Landing

None - the routes serve only this site's own page, and the removed code is in git.

## Criteria

### S1: only the team ends a paid order (P1)

A customer of a paid order is told whom to contact, and nothing they send cancels it.

**Acceptance Criteria**

1. IF the customer asks to cancel a paid order THEN the API SHALL answer 409 `not_cancelable`, and leave the order, its refunds and its emails as they were
   - paid a minute ago → 409; preparing, sent, delivered → 409; the body `{ "paid": true }` of an older page → 409
2. IF an order that waits is paid at the moment of canceling THEN the API SHALL answer 409 `not_cancelable` and the order stays paid
3. The API SHALL answer 404 to `POST /api/orders/:number/withdraw`
4. WHEN the customer cancels an unpaid order THEN it SHALL end as today, with the question first and "Nada foi cobrado"; IF it was refused THEN the page SHALL show that the order was not canceled and its state of now
5. WHILE a paid order can be given up, its page SHALL show the store's email, which opens a message with the order's number as subject, and a WhatsApp link with the number written, and no button that cancels
   - not delivered → "até 7 dias depois de receber"; delivered on 10 December → "até 17/12/2026"
6. The API SHALL send `canWithdraw` true for a paid order until the end of the 7th day after the delivery, in São Paulo, and false after it, or once the withdrawal is recorded
7. WHILE a withdrawal is recorded, the page SHALL say that it was received; after the period it SHALL say that the period ended and offer WhatsApp

### S2: the emails and the pages say the same (P1)

8. The emails of payment and of delivery SHALL say to answer the email or use WhatsApp to give up, with the 7 days or the last day; the one of "continua valendo" SHALL send the customer to the same contacts
9. WHILE the store sells, `/ajuda`, `/envio-e-trocas` and `/termos` SHALL say that an unpaid order is canceled on its page, and that a paid one is given up by email or WhatsApp, until 7 days after receiving, with the money returned

## Out of scope

| Excluded | Why |
| --- | --- |
| Canceling and refunding in the panel with who pays what, recording a withdrawal there, and the amounts in the refund texts | thread "Cancelar e estornar pelo painel" |
| A button on the site that only tells the team | offered to the owner on 2026-12-22 because of Decreto 7.962, art. 5; not answered |
| Who pays the return freight, and the returned candles | waits for the owner, `docs/dev/copy-todo.md` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Whether an unpaid order is included | the customer still cancels it on its page | "desistência" is of a purchase, no money moved, and it frees the candles; standing mandate | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Standing mandate, for what the request leaves open: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions

## Differences from the source

None - no source draws this

## Sources

- Renato, 2026-12-22, project thread - binding - "tire a opção de desistência pelo usuário, faça ele mandar um email ou falar no whatsapp. E daí, do lado do painel com as compras, a gente poder cancelar e estornar, com as opções de quem paga o quê." The second sentence belongs to the other thread
- Decreto 7.962/2013, art. 5 - non-binding - user: "tire a opção de desistência pelo usuário" - the law lets the customer give up by the same tool used to buy; the owner was told
