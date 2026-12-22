# Candles sold without a stock count

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He asked for the feature itself on 2026-12-22, quoted in Sources)
**Settled mid-build:** none
**Review:** <written when the review is sent>
**Fix pass:** <written when the fix pass is made>
**Break the plan:** round 1 - critical: 0, high: 1 - turning the control back on put an old count on sale before anyone could correct it, because "Estoque" no longer let an untracked candle be counted; now it does, and the switch says to count before saving (10, 11)

## Problem

Every size of every candle is sold only up to the number the team counted. A candle that is poured after the order has no such number: at zero the site says "Esgotada", the panel says that something is missing to sell, and a made-up number runs out in the middle of a sale. The source gives no number for the cost.

When this ships, someone of the team turns off "Controlar estoque" in one candle, and that candle stays for sale in all its sizes with nothing counted, while the others go on as today.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Change how the other candles sell | the column starts as `true` for every candle, and each query reads it from the candle of the size | 1, 8 |
| Lose or change a count, a price or anything typed in the panel | the migration adds one column with a default; an untracked sale writes no count and no movement | 1, 5, 11 |
| Sell a counted candle beyond its count, during a change of the setting | the save and the purchase lock the same `product_sizes` rows, and the purchase reads the setting after it has the lock | 8, 9 |
| Put an old count on sale when the control is turned on again | an untracked candle can be counted in "Estoque", and the switch says to do it before saving | 10, 11 |
| Return units to the stock that never left it | an untracked sale leaves `order_items.taken` at 0, and only `taken` goes back | 6 |
| Refuse or refund a payment because an untracked candle "ended" | the units left come from one SQL rule, `freeUnits`, used by the catalog, the purchase and the payment | 4, 5 |
| Turn the control on or off by an old page of the panel that does not know it | an absent field keeps what is stored (AD-020), and the version check stays | 12 |

## External behavior

None - no third party is touched: quotes, payments and labels receive the same items as today.

## Shape

This reuses the product form, its version check and its log, and the rule of the units left, which was written in three queries and becomes one function. The rules run in `apps/api/src` and `packages/core`, covered by Vitest; the gestures run in Playwright.

1. "Controlar estoque" on `product-page.tsx` (exists) -> `PUT /api/admin/products/:id` -> `products.ts` (exists) - persists `products.tracks_stock` (door 1) and the log
2. `sale.ts` (exists) - `freeUnits` is the count minus what waiting orders hold, or no limit for an untracked candle
3. `catalog.ts` (exists) - reads 2, so the size is `open` with 10 available, the limit of one purchase
4. `purchase.ts` (exists) - reads 2 inside the lock, and makes the order
5. `payments.ts` (exists) - reads 2 when the payment arrives, and takes units only from tracked candles
6. `panel.ts` `sizeGaps` (exists) - an untracked candle never lacks "estoque", read by `overview.ts` and `products-page.tsx`
7. `stock-page.tsx` (exists) - shows "Sem controle" in the place of the number, and still records a count

```mermaid
flowchart TD
    A[product-page.tsx] -->|1| B[products.ts]
    B --> C[(products.tracks_stock)]
    C --> D[sale.ts freeUnits, 2]
    D --> E[catalog.ts, 3]
    D --> F[purchase.ts, 4]
    D --> G[payments.ts, 5]
    C --> H[sizeGaps, 6]
    C --> I[stock-page.tsx, 7]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "sold out" meant "no unit left", now needs a tracked candle - `saleOf` in `sale.ts`, which branches on the units left and does not change |
| stored data | nothing to migrate: every candle starts tracked. Counts stay stored while the control is off, and are valid again when it is back on |
| readers | site: `available` and `sale` keep their shape, so the bag, the quick purchase and the candle's page do not change. Panel: "Início", "Produtos", "Estoque", the candle. The text of canceling an order says "As velas voltam ao estoque", which is not true of an untracked candle, and is reworded |
| shared code | `heldUnits` - callers `sale.ts`, `catalog.ts`, `payments.ts`, all moved to `freeUnits`; `sizeGaps` gains the candle's setting - callers `overview.ts`, `products-page.tsx`; `PanelProduct` gains `tracksStock`; `ProductForm` gains it as optional - callers `product-page.tsx`, `admin.test.ts` |

```mermaid
erDiagram
    Product ||--o{ ProductSize : "has"
    ProductSize ||--o{ OrderItem : "is sold in"
    ProductSize ||--o{ StockMovement : "is counted by"
```

New: nothing - one column in Product (door 1). One-way constraints: none.

```mermaid
stateDiagram-v2
    [*] --> tracked
    tracked --> untracked : team turns the control off
    untracked --> tracked : team turns it on, the last count is valid again
```

An order that waits for payment during a change is judged by the setting at the moment its payment arrives.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `PUT /api/admin/products/:id` | as today, plus `tracksStock` (boolean, optional) | the product, plus `tracksStock` | `200`, `400 invalid`, `401`, `403`, `404`, `409 changed_elsewhere`, as today | the team |
| `GET /api/admin/products`, `/products/:id`, `/stock` | nothing | as today, plus `tracksStock` | `200`, `401`, `403`, `404`, as today | the team |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Where the setting is stored | `products.tracks_stock boolean NOT NULL DEFAULT true` | on `product_sizes` - he asked about products; a candle poured to order is so in all its sizes, and a size added later would silently start counted. A null `stock` - it loses the count, and breaks the version still running during a publish |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A candle sells without a count (P1)

One switch in the candle, and the site sells it with a stock of zero.

**Acceptance Criteria**

1. WHEN the migration runs THEN every candle SHALL be tracked, and every other stored value SHALL stay as it was
2. WHEN someone turns off "Controlar estoque" in a candle and saves THEN the panel SHALL keep it off after a reload, and the log SHALL say "controle de estoque desligado"
3. WHILE a candle is untracked the site SHALL offer each of its complete sizes as `open`, with 10 available
   - stock 0 → open, 10; stock 0 without weight → off, as today; 12 units held by waiting orders → open, 10
4. WHEN an untracked candle with stock 0 is bought THEN the order SHALL be made, and SHALL be refused only for what refuses any order
   - 10 units → made; 11 → `400 invalid`; together with a tracked candle that ended → `409 sold_out`
5. WHEN the payment of an order that is not a test arrives THEN an untracked candle SHALL keep its count, get no movement, and not mark the order as short
   - count 3, 1 bought → still 3; payment after the order expired → paid, not refunded; one tracked and one untracked → only the tracked one goes down
6. WHEN an order is canceled THEN only the units it had taken SHALL go back
   - bought untracked, control turned on, canceled → count unchanged; bought tracked, control turned off, canceled → its units go back
7. WHILE a candle is untracked "Início" and "Produtos" SHALL NOT list "estoque" as missing, and SHALL go on listing its price, photo, weight and measures

### S2: The other candles, and turning the control back on (P1)

The count goes on being the limit everywhere else, and is valid again when wanted.

**Acceptance Criteria**

8. WHILE one candle is untracked every other candle SHALL be limited by its own count
9. WHEN the control is turned on again THEN the candle SHALL sell up to its last count minus what waiting orders hold
   - count 0 → sold out; count 5 with 2 held → 3
10. WHILE the switch is on and what is saved is off THEN the form SHALL say that the last count is valid again after saving, and lead to "Estoque" to check it before
11. WHILE a candle is untracked "Estoque" SHALL show "Sem controle" in the place of the number of each size, and its button SHALL still open the count, which says that it limits no sale now, shows the last number and leads to the candle
12. IF a save does not carry `tracksStock` THEN the API SHALL keep what is stored

## Out of scope

| Excluded | Why |
| --- | --- |
| A setting for each size | see door 1; it can be added later |
| A preparation time for each candle | he asked only about the stock; the one in "Envio" is promised for every order. Told to him |
| A limit of orders for each day | not asked |
| Saying on the site that the candle is made to order | it is text of his for the public, and he did not say that this is the reason |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Whether "produtos isolados" are candles or sizes | candles | his word is "produtos"; the coordinator left the choice to this research | y |
| What a new candle starts with | tracked | as today; the option is for single products | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 what may be decided without asking: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Assumptions

## Differences from the source

None - no design came with the request; the switch follows "Mostrar no site", which exists.

## Sources

- Renato, 2026-12-22 - binding - "Crie a opção para não precisar de estoque em produtos isolados. faça research antes pra ver onde afeta no app, pois é algo central."
