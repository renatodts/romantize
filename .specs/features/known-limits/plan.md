# Known limits of the store

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. Asked on 2026-12-22 if the roadmap goes on, the coordinator chose these six points)
**Settled mid-build:** none
**Review:** sent at 5c05ed7
**Fix pass:** done - whether the money came is read where the order ends, so a sale that was just lost is never told of money, and one whose card was in review past the hour is; and the catalog says by itself that there is a store (`open`), so a store without accounts is also called paused
**Break the plan:** not owed - no write to a third party is added or changed, nothing new is stored, and no door is one-way

## Problem

The reviews of earlier stages left six limits written down and not fixed. All six are still in the code of 9906c11:

1. The limit of 10 units of a size counts for one purchase, and one visitor may make 10 purchases an hour without paying. So one visitor can hold up to 100 units of every size for an hour.
2. While sales are paused, `/termos` and `/envio-e-trocas` say that the site takes no payments, and leave out how someone who already bought cancels. `/ajuda` leaves it out too.
3. A public key of a test, beside a real token, is taken as good: the store opens, and every card fails.
4. The page of an order received outside the site and returned in part shows only the amount. The email shows what was taken.
5. When money is marked as received, the open order is canceled with an email that says "Nada foi cobrado" to someone who just paid.
6. The reading of superbaileys gets only what is left of the minute that the sending used. With a long queue and slow answers it never runs.

The source gives no number for the cost: the store does not charge yet.

When this ships, a customer reads only what is true of their money, one visitor cannot hold more than one purchase takes, and neither a wrong key nor a slow queue stops anything in silence.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Refuse someone who is paying for a sale agreed with the team | `orderSale` names no visitor, so its orders are neither counted nor refused | 3 |
| Lock every customer out because the proxy stopped saying who they are | an unknown address is never counted | 3 |
| Tell someone whose purchase was simply canceled that their money came | only a sale whose money was said to be received cancels with that reason | 10 |
| Write a credential to the log | the gaps name the variable and never its value | 6 |

## External behavior

None - no third party is called in a new way. That `TEST-` begins the test credentials of Mercado Pago is already relied on for the token (`isTestToken`); newer test credentials begin like the real ones, and stay impossible to tell apart.

## Shape

It reuses `limited`'s way of telling visitors apart, `isTestToken`, `keptCosts` and the email writer. The rules run in `apps/api/src`, where vitest reaches them with a database; what the pages say is rendered in vitest too.

1. `POST /orders` -> `storeRoutes` (exists) - finds the visitor's address, and hands on the orders it made in the last hour, from memory
2. `createOrder` (exists) - with the sizes locked, refuses what would pass 10 waiting units of a size, and notes the new order
3. `markReceived`, `takeSale`, `settleSales` (exist) -> `cancelWaiting` (exists) - says that the money came, with the sale's link
   `tendOrders` (exists) does the same when the hour ended first
4. `work` (exists) - gives the reading its own minute
5. `liveGaps`, `liveStore` (exist) - refuse the test key
6. out: the pages of help, terms, shipping and of the order

```mermaid
flowchart LR
    V[POST /orders] -->|1| R[storeRoutes] -->|2| C[createOrder]
    M[markReceived, takeSale, settleSales] -->|3| W[cancelWaiting] --> E[announce]
    T[work] -->|4| S[sendOrders]
    T -->|4| F[readFeed]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | the limit of units of a purchase now counts what the same visitor has waiting (AD-055) |
| stored data | nothing to migrate |
| readers | the checkout page shows the new refusal |
| shared code | `hasStore`, in `catalog-reader.ts`, is the one rule of whether the site has a store - used by privacy, terms, shipping and help, and read from the new `store.open` of the catalog; `cancelWaiting` takes options instead of `author` - callers: `cancel.ts` (2), `sales.ts` (3); `createOrder` takes the visitor - callers: `routes.ts`, `orderSale`; `readFeed` and `sendOrders` keep their signatures |

Data: none - nothing stored changes, only which orders are made. The catalog gains `store.open`

States: none - no order gets a new state

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/orders` | as today | as today, and `error.code` `too_many_waiting` | `409` | anyone |

## Landing

None - nothing is stored, and the contract with superbaileys (`docs/integration.md`) stays as it is

- Nothing else in this change is hard to reverse

## Criteria

### S1: one visitor holds no more than one purchase (P1)

**Acceptance Criteria**

1. IF the units of a size that wait for payment in the orders of the same address, made in the last hour, and the ones asked for now are more than 10 THEN `POST /orders` SHALL answer 409 `too_many_waiting` and hold nothing
   - 6 waiting and 4 more → 201; 6 waiting and 5 more → 409; 5 of another size → 201; the same from another address → 201
   - two requests at once, of 6 each → one 201 and one 409
2. WHEN one of those orders is paid, canceled or expired THEN its units SHALL no longer count
3. The order of a won sale, a candle without stock control, and a request whose address is not known SHALL never be refused by this
4. WHEN the checkout gets `too_many_waiting` THEN it SHALL say that an order with these candles already waits for payment, and what to do

### S2: a test key does not open the store (P1)

5. IF `STORE_MODE=live` and `MERCADO_PAGO_PUBLIC_KEY` begins with `TEST-` THEN the store SHALL sell nothing new, and offer no card
6. The log SHALL then name the variable and never its value

### S3: the customer reads what is true of their money (P1)

7. WHILE an order received outside is canceled with a part returned, its page SHALL show each cost that was taken, before and after the return, as the page of a Pix does; with nothing taken, it shows only the amount
8. WHEN the team marks a sale as received, or superbaileys says so, and an open order is canceled for it THEN the email SHALL say that the payment came, that nothing else is to be paid by the site, and give the sale's link to finish it, and SHALL NOT say "Nada foi cobrado"
9. That SHALL hold too when the order ends later, because a card was in review
10. WHEN an unpaid order is canceled for any other reason, a lost sale included THEN the email SHALL say that nothing was charged in this order
11. The page of an order canceled without a payment SHALL say "Nada foi cobrado neste pedido.", which is true in both cases

### S4: paused sales are called paused (P1)

12. WHILE the store serves orders and does not sell, `/termos` SHALL say that purchases on the site are paused, that new ones are made by WhatsApp, and how someone who already bought cancels, and SHALL NOT say that the site takes no payments yet
13. WHILE it is so, `/envio-e-trocas` SHALL say how someone who already bought gives up, and `/ajuda` SHALL keep "Posso cancelar?" and "Onde está o meu pedido?"
14. WHILE the store is off, or while it sells, the three pages SHALL say what they say today

### S5: the reading has its own time (P1)

15. WHEN the sending uses all of its minute THEN the reading SHALL still ask superbaileys in the same round
16. The reading SHALL still ask at most every 10 minutes, and 20 pages at a time

## Out of scope

| Excluded | Why |
| --- | --- |
| Stopping someone who holds 10 or fewer units, again and again | it looks like any customer who did not pay. A smaller purchase or a shorter hold would cost real sales, so it is the owner's choice. The team frees the units at once by canceling the order in the panel |
| An attack from many addresses | the limit of 100 orders an hour for everyone stays |
| The units of a visitor after a restart of the API, or past an hour | the address is kept only in memory and for an hour, as `/privacidade` says |
| Test credentials that begin with `APP_USR-` | nothing in them tells; a real purchase proves them (`docs/opening.md`) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| How much one visitor may hold | as much as one purchase: 10 of each size | no honest purchase of today is refused; standing mandate | y |
| The words of the paused pages | facts only; the pages stay marked as provisional | the legal texts wait for the owner in `docs/dev/copy-todo.md`; standing mandate | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Standing mandate, for what the request leaves open: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions

## Differences from the source

None - no source draws this

## Sources

- The coordinator's note of 2026-12-22, project thread - binding - the six points; a change to the contract with superbaileys is only proposed
- `.specs/features/store-opening/review.md` and `.specs/features/crm-integration/review.md`, "Notes" - binding - where each limit was found
