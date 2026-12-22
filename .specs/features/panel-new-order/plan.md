# Orders and sales asked from the panel

**Approved**: not given for this plan, which the owner has not read. He approved the design it builds ("Ficou muito bom", 2026-12-22) and its construction in phases ("Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado"). It is built under that and his standing mandate, quoted in Sources
**Settled mid-build:** no words of the owner. By the builder: the API of all slices was built first and its screens after, against "slice by slice", so there are two commits and not six; `held` of door 2 is who was typed, `{ name, whatsapp, email }`, and not `true`, with `until`, when to stop trying; "Novo pedido" is also over the list; the discount has a line to type on, where the source draws only its value
**Review:** sent at 6e8a71b
**Fix pass:** done - a purchase is not changed while nobody said who it belongs to; one being given up makes no order by itself, and none at all once the CRM accepted it; erasing a person also takes what was typed for somebody else's sale; a paid order empties what was asked before; the 12 measures of the screens; two sentences of the notes that promised too much. By the builder: a customer who completes the purchase while the CRM did not answer the loss yet still buys it
**Break the plan:** round 1, 2026-12-22 - critical: 3, high: 3, all taken - a retry that is not told `422` never frees a request that may have been applied (11, 12); the contact that the CRM has instead of the typed one stops the link and the paid order until somebody confirms (13, 7, 21); `buyer` goes when the sale becomes of another person (9); the same id with another form is refused, and the paid order is made by a request of its own (4, 7); a pending loss ends when the sale changes, and can be called off (17, 19); "Editar venda" has no payment, which is "Já recebi", at once and here (15)

## Problem

Somebody who agrees on a purchase by WhatsApp has to leave the panel, make the sale in the CRM, wait for it to come, and then send its link. To change a discount, or to say that the customer gave up, they leave the panel again. What the customer already said, such as the address, has nowhere to go: the customer types it again in the link. The owner asked for it: "Consigo adicionar um botão para adicionar os pedidos, um novo pedido, pelo painel do site mesmo? [...] É mais pra facilitar. Já mande com todos os campos." The source gives no number for the cost.

When this is turned on, a purchase is made, changed and given up in "Pedidos", with everything that is known typed once, and the CRM stays the owner of the sale. While it is off, which is how it is published, the panel is exactly what it is today.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Two clicks, a repeated request or a retry make two sales | the id comes from the page, is the primary key of `sale_requests` and is the `requestId` of every try; superbaileys makes one sale for each | 4, 10 |
| Somebody makes the purchase again while nobody knows if the first exists | one whose end is unknown stays on the board, can only be asked again with the same id, and is let go only by somebody who says that they looked in the CRM; `in_doubt` remembers that a try had no answer, and after one only a `422` or a `200` says something | 11, 12 |
| A sale has other prices than the ones that were on the screen | the API refuses another total before asking, and `takeSale` uses the prices kept with the request, not the ones of when the answer comes | 5, 6 |
| CPF or address goes to the CRM, to a log or to `integration_messages` | they are in another column than the request, and the request is made field by field | 3 |
| CPF or address outlives the wish of its person, or its use | `forgetPerson` empties both tables; they are emptied when an order paid the sale, 30 days after it was lost, and 60 days after its prices, and at once when the sale becomes of another person | 9 |
| The link, the address, the CPF or a paid order goes to somebody that the CRM had in the place of who was typed | when the WhatsApp, the email or the first name differ, nothing is sent and nothing completed, and the private data is held until somebody says that it is the same person | 7, 13, 21 |
| CPF is shown to whoever has the link | the page gets only its middle digits, and the API fills it in when the field comes empty | 8 |
| A change overwrites what somebody else did in the CRM | `saleVersion` is the version that was on the screen, and superbaileys refuses `sale_changed` | 15 |
| A customer who is paying, or paid, has the sale changed or given up by a retry | a retry first looks for an order of the sale, and with one it ends without asking | 17 |
| An order is born paid when nobody received money | only a sale that somebody said was received, in the form, is completed by itself, and once: its order has the id of the sale as `request_key` | 7 |
| A loss that waits ends a sale that was agreed again meanwhile | a `sale.won` that changes the terms ends it without asking, and anybody can call it off | 19 |
| Something changes for the team before superbaileys is ready | `INTEGRATION_SALES=on` is the only thing that turns it on, by itself, and without it no route asks and no button is there | 1 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `sale.requested` and `sale.loss_requested` with the same `requestId` are applied once, and answer how the sale is now | vendor support | the closed contract, sections 4 and 5, accepted by superbaileys, 2026-12-22: "O mesmo `requestId` nunca cria duas vendas nem envia duas mensagens, também com dois pedidos ao mesmo tempo. Repetido, devolve o estado de agora" |
| After `422`, `429` or `503` nothing was done; another `5xx`, or silence, says nothing | vendor support | the same, sections 4 and 8: "Só um `200` fica ligado ao `requestId`. Depois de `422`, `429` ou `503`, nada foi feito" |
| `200` without `sale`, or without `applied: true`, means that it does not know the request yet | vendor support | the same, section 4; the owner, 2026-12-22: "um 200 sem "sale", sem "applied: true" ou sem "status" continua significando "ainda não disponível"" |
| The `sale.won` also comes by the queue, perhaps before the answer, with the `requestId`, which stays in later versions | vendor support | the same, section 5 |
| The contact of a new sale is found by id, WhatsApp or email, and only what was empty in it is filled in; the contact of a sale is never exchanged | vendor support | the same, section 5 |
| A version that changed only the contact, `linkSentAt` or `conversationUrl` is not `sale_changed` | vendor support | the same, section 5 |
| `sale.lost` comes by the queue after `applied: true`, once; a sale is won again only by a person there | vendor support | the same, section 5 |
| superbaileys reads `/info` and `/products` while it answers | test | the request leaves outside a transaction; a test reads both from inside the simulated answer |

Nothing here was tried against the real superbaileys: its phase 3 is not live. That is phase 6 of the design, and why this is published off.

## Shape

It reuses `Crm.ask`, `takeSale`, `readMessage`, `createOrder`, `listForSale`, `shippingOptions` and `listContacts`. The rules run in `apps/api/src/store` and `packages/core`, and every word and choice of the page in `new-sale-words.ts` and `card-words.ts`, all covered by Vitest.

1. the form -> `POST /api/admin/sales`, `/sales/:id/change` or `/sales/:id/loss` -> `store/sale-requests.ts` (new) - reads and checks the form, works out the prices, and records the request, the prices and the private data (door 1), in a transaction
2. after it, outside any transaction, `sale-requests.ts` (new) -> `Store.crmSales` (door 3), the `Crm.ask` of `integration/ask.ts` (exists)
3. a `200` with a `sale` is read by `readMessage` (exists) and taken by `takeSale` (exists), exactly as a `sale.won` of the queue
4. `takeSale` (exists), from the answer or from the queue, finishes the request of that `requestId` in its own transaction: uses its prices, moves the private data to the sale, notes who asked
5. the page asks `/sales/:id/complete` for a sale that was received and has everything -> `sale-requests.ts` (new) -> `createOrder` (exists)
6. `integration/work.ts` (exists), each round -> `sale-requests.ts` asks again what has no answer, and completes what could not be completed
7. out: `board.ts` and `team-sales.ts` (exist) read the requests; `sales.ts` and `purchase.ts` (exist) read the private data for the page of the link

```mermaid
sequenceDiagram
    participant F as the form
    participant R as sale-requests.ts
    participant C as Store.crmSales
    participant S as superbaileys
    participant T as takeSale
    participant O as createOrder
    participant J as work.ts
    F->>R: 1. everything that is known
    R->>R: 1. check, prices, record
    R->>C: 2. sale.requested, without CPF or address
    C->>S: signed
    S-->>R: 3. readMessage: 200 with the sale, a refusal, or silence
    S->>T: 4. or sale.won, by the queue
    R->>T: 3. the sale of the answer
    T->>T: 4. finish the request
    R->>O: 5. received, and nothing missing
    R-->>F: done, waiting or refused
    J->>R: 6. what has no answer yet
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "a sale waits for its customer" now also means "a purchase that the CRM did not confirm yet", which is no sale: it comes apart, in `requests` of the board and of the list, so nothing that branches on `card.kind` meets it |
| stored data | a new table, `sale_requests`; `won_sales` gains `buyer` and `complete_at`, null for what exists. Nothing to fill in |
| readers | the board, its counts and "Com problema", the list, the dialog of a sale and its history, the page of the link, which comes filled in, and "Integração", which lists both requests |
| shared code | `Store` gains `crmSales`, null by default - made in `store.ts`, `serve.testing.ts`, `store.testing.ts`, filled in `main.ts`. `readIntegration` gains `sales` - `main.ts`, tests. `takeSale` - callers `inbox.ts`, the simulation of `team-routes.ts`: both go on as they are. `agreedShipping` prefers the way that the team chose - callers `quoteSale`, `createOrder`. `createOrder` with a sale - callers `orderSale` and the new one. `forgetPerson`, `eraseTestOrders`, `tieOrder`, `forgetMessages` and `orderKinds` cover the new data. `TeamSale` gains `version` and `can`; `BoardSale` gains `request`; `AgreedSale` gains `known`; `Board` and `BoardList` gain `requests` and `asks` |

```mermaid
erDiagram
    sale_requests }o--o| won_sales : "made, changes or gives up"
    sale_requests }o--|| user : "asked by"
    won_sales |o--o{ orders : "is paid by"
```

New: `sale_requests`, tied to a sale once there is one. One-way constraints: `id` is the `requestId` (door 1).

States of a request:

```mermaid
stateDiagram-v2
    state "asking: no answer yet" as asking
    state "told: given up there, sale.lost to come" as told
    state "refused: the team has to look" as refused
    state "done" as done
    [*] --> asking : recorded, before it leaves
    asking --> asking : 429, 503, other 5xx, silence, a sale that cannot be read
    asking --> done : 200 with the sale, or sale.won with its id
    asking --> [*] : refused while the form is open, so nothing is kept
    asking --> refused : 422 in a retry, 3 days without an answer, an order came first, or a loss of a sale that changed
    asking --> [*] : a change or a loss is called off
    asking --> told : 200 applied, of a loss
    told --> done : sale.lost, a newer sale.won, or an hour
    refused --> asking : somebody asks again with the same id, only after silence
    refused --> done : sale.won with its id, after all
    refused --> [*] : somebody corrects it, or lets it go
```

What superbaileys can do to a sale meanwhile: change it (`sale.won`), lose it (`sale.lost`), win it again (`sale.won`), merge its contact. Each comes as today, through `takeSale`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/admin/sales/form?sale=&request=` | the sale to change, or the request to correct, or none | the candles for sale with prices, whether there is pickup, how a message goes, and what is known | 200, 401, 403, 404, 409 `not_now` | the team; 401, 403 |
| `POST /api/admin/sales/quotes` | `cep`, `items` | the ways to send, as in `/shipping/quotes`, also for what is sold out | 200, 400, 401, 403, 409 `not_for_sale`, 422 `no_shipping`, 503 | the team; 401, 403 |
| `POST /api/admin/sales` | the form: `id`, the contact, CPF, address, items, discount, shipping, `received`, `totalCents`; `replaces`, a refused request | `state` (`done`, `waiting`, `refused`), `id`, `sale`, `order`, `problem`, `said` | 200, 400 `invalid`, 401, 403, 409 `not_now`, `price_changed`, `sold_out`, `not_for_sale` | the team; 401, 403 |
| `POST /api/admin/sales/:id/change` | the form, with `version` | the same | 200, 400, 401, 403, 404, 409 `not_now`, `price_changed`, `not_for_sale`, `crm_waiting` | the team; 401, 403 |
| `POST /api/admin/sales/:id/loss` | `id` | the same | 200, 400, 401, 403, 404, 409 `not_now`, `crm_waiting` | the team; 401, 403 |
| `POST /api/admin/sales/:id/complete`, `/api/admin/sales/:id/same` | -; `same`, whether the contact of the CRM is who was typed | `order`; the sale | 200, 400, 401, 403, 404, 409 | the team; 401, 403 |
| `POST /api/admin/sales/requests/:id/retry`, `DELETE /api/admin/sales/requests/:id` | - | the same; `{}` | 200, 401, 403, 404, 409 `not_now` | the team; 401, 403 |
| `GET /api/sales/:id`, `POST /api/sales/:id/order` | `cpf` may be empty when it is known | `known`: address, pickup, and `cpfHint` such as `•••.982.247-••` | 200, 201, 400, 404, 409, 422, 503, as today | whoever has the link; 404 for the rest |
| `POST` to `INTEGRATION_URL`, `sale.requested` and `sale.loss_requested` | the closed contract, section 5 | `sale`; `applied` | 200, 400, 401, 404, 413, 422, 429, 503, as section 8 | the store, signed; 401 for the rest |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. What was asked of the CRM about a sale | `sale_requests(id uuid primary key, kind text in ('create','change','lose'), sale_id uuid null references won_sales, user_id text, test boolean, state text in ('asking','told','refused','done'), in_doubt boolean, form_hash text, request jsonb, agreed jsonb, buyer jsonb, problem text, said text, attempts integer, next_at timestamptz, created_at timestamptz)`. `request` is exactly the `data` that is sent; `agreed` the items with their prices; `buyer` what stays in the store. All three are null once it is `done`, and the row stays 30 days, so that a repeated click finds it | a row of `won_sales` with an invented `external_id` until the real one comes - every reader of sales would have to know it, and the older version, which runs beside, does not |
| 2. What the team knows of who buys, before the order | `won_sales.buyer jsonb`: `{ cpf, pickup, cep, street, number, complement, district, city, state, shippingId }`, texts, empty where unknown, `until`, when to stop trying to make its paid order, and `held: { name, whatsapp, email }`, who was typed, while nobody said that the contact of the CRM is that person; and `won_sales.complete_at timestamptz`, when to try next to make its paid order by itself, null for never | columns, as in `orders` - ten more that only one page reads, in a table that is read on every board. Name, WhatsApp and email are not in it: they are the CRM's |
| 3. The switch | `INTEGRATION_SALES=on`, in the API, needing `INTEGRATION_URL` and `INTEGRATION_SEND_SECRET`; it makes `Store.crmSales`, apart from `Store.crm`, which is the one of the messages | one switch for both - superbaileys delivered the messages first |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a purchase is made from the panel (P1)

Somebody types what was agreed, and the sale is in the CRM and on the board.

**Acceptance Criteria**

1. WHERE `INTEGRATION_SALES` is not `on`, or `INTEGRATION_URL` or `INTEGRATION_SEND_SECRET` is missing, the panel SHALL be as before this feature: no "Novo pedido", "Editar venda" or "O cliente desistiu", the three `POST` refused with 409 `not_now`, nothing recorded or sent; the log SHALL say why when it is on and cannot work. It SHALL not depend on `INTEGRATION_MESSAGES`, nor that on it
   - turned off with a request without an end → it is not asked again, stays visible, and can be let go
2. WHERE it is on, WHEN somebody uses "Novo pedido", at the top of "Pedidos", the "+" on a phone, THEN the system SHALL show the form of `.specs/features/panel-new-order/captures/novo.png` over the board, in the whole screen of a phone, one part under the other with its button at the bottom; leaving it with something typed SHALL ask first
3. WHEN it is sent THEN superbaileys SHALL get one signed `sale.requested` with `saleId` and `saleVersion` null, `contact`, `items`, `discountCents`, `shippingCents` (null when nobody typed one, and for a pickup), `received`, `receivedCents` (the whole total, only when it was received), and the name and the id of who asked; never the CPF, the address, the pickup or the way to send, there or in "Integração"
   - `contact.id` goes only for a contact chosen from the list whose WhatsApp, or email without one, is still the one that the store knows; else null
4. WHEN the same `id` comes twice, also at the same time, THEN one request SHALL be recorded and superbaileys SHALL be asked once by the page; the second answer says how the first is
   - with anything else in the form → 409 `request_reused`, and the page says that the first one was sent and leads to the board
5. IF the form is wrong THEN nothing SHALL be recorded or sent, and each field SHALL say why
   - no candle; neither WhatsApp nor email; a WhatsApp, email, CPF, CEP or UF that does not exist; more units or sizes than `bagLimits`; a discount over half of the candles; a total that is not the one of the prices of now → 409 `price_changed`, and the form shows the new prices
   - not received: a candle that is off or without enough units → `not_for_sale`, `sold_out`; received: the stock is not looked at
   - everything but the candles and one contact may be empty, and part of an address too
6. WHEN the sale comes, by the answer or by the queue, THEN it SHALL have the prices that were on the form, also if they changed meanwhile, for the 30 days of today; and the request SHALL be finished once, whichever came first, with "Venda criada no painel" and who did it in the history
7. WHEN it was received and has name, WhatsApp, email, CPF, and the address or a pickup, THEN its order SHALL be made at once, by a request of its own after the sale is there, and by the job when the page is gone, paid outside, by the way that was chosen or else the cheapest, at the shipping of the form, and be in "A preparar"; the customer gets the email of a paid order, and the form says so before
   - no carrier answers → tried again each minute for an hour, and the sale waits in "Aguardando cliente"; refused, or an hour later → the link completes it, filled in
   - the contact of the CRM is not who was typed → 21
   - received, with something missing → "Aguardando cliente", "Já paga, faltam os dados"
8. WHEN the customer opens the link THEN the address, the pickup and the way to send that the team knows SHALL be filled in, and may be changed; the CPF SHALL show as "•••.982.247-••" and be used when the field stays empty; what was not typed is asked for as today
9. WHEN an order pays the sale, or its person is erased, or 30 days after it was lost, or 60 after its prices, or its contact becomes another one with neither the same WhatsApp nor the same email, THEN `buyer` SHALL be emptied; erasing a person SHALL also delete the requests with their email or of their sales

### S2: the CRM does not answer (P1)

Nothing is lost, and nothing is made twice.

10. IF the answer is `429`, `503`, another `5xx`, none in 16 seconds, or a `sale` that cannot be read THEN the form SHALL close, say that the CRM did not answer, and the board SHALL show a card "Esperando o CRM" in "Aguardando cliente", with the name, the contact, the candles and the total; the store SHALL ask again with the same `requestId` and `timestamp` 30 seconds, 1, 2, 4... minutes later, up to an hour, for 3 days
   - a restart in the middle → the same, from the row; two rounds at once → one asks
11. IF superbaileys refuses at the click, with `422`, `400`, `401`, `404`, `413`, another `4xx`, a redirect or a `200` without `sale`, THEN nothing SHALL be kept, and the form SHALL stay open with what was typed and say why: the `message` of a `422`, or what the code means; IF it says `422` in a retry, or anything of these when every try before had `429` or `503`, or 3 days went by, THEN the card SHALL turn red, count in "Com problema", and say why
   - `200 {}` → "O CRM ainda não cria vendas pela loja."; silence, then `401`, `404` or `200 {}` → asked again, as silence, with the reason on the card
12. WHEN somebody opens a red card THEN they SHALL be able to correct it, which opens the form filled in and takes the place of the old one, or let it go; where a try had no answer, after 3 days, instead of correcting, "Tentar de novo" SHALL ask with the same `requestId`, and letting it go SHALL first say to look in the CRM

### S3: the link goes with it (P1)

13. WHEN the form has a WhatsApp and messages leave by the CRM THEN its button SHALL be "Criar e enviar pelo WhatsApp", and once the sale is there the message of today SHALL be sent, as the one of the box; its arrow has "Criar e enviar por email", with an email, and "Só criar"
   - messages do not leave by the CRM → "Criar e abrir a mensagem", which opens the sale at its message; only email → "Criar e enviar por email"; received and complete → "Criar pedido pago", without an arrow; the contact of the CRM is another → 21; the message did not leave, or the CRM did not answer → the page says that the link was not sent
14. WHEN somebody types 3 letters of a name, or 4 digits of a WhatsApp, THEN up to 5 known contacts SHALL be offered, and choosing one SHALL fill in the name, the WhatsApp and the email; the CEP fills in the address as in the purchase; with a CEP and candles, "Envio" SHALL have the ways and prices, and choosing one SHALL put its price in "Frete cobrado", which can be another; WHEN the CRM knew the contact by another name, WhatsApp or email THEN the page SHALL say that the one of the CRM stays

### S4: a sale is changed (P1)

15. WHERE it is on, WHILE a sale waits for its customer, was not received and has no request without an end, "Editar venda" SHALL be in its menu and its dialog, as in `.specs/features/orders-board/captures/sale.png`, and open the same form, without "Pagamento", with what is known, "Salvar", and name, WhatsApp and email closed where they are filled, saying that they are corrected in the CRM; saving SHALL send `sale.requested` with the sale and the version that was on the screen, the higher of the taken and the waiting one
   - `sale_changed` → nothing is saved, the form says so and shows the sale as the store knows it now; `sale_not_won`, `sale_already_paid` → its message
   - money that came is told in "Já recebi", as today, which stops the payment at once; WHILE a change has no end it SHALL be refused with 409 `crm_waiting`
16. WHEN a change is taken THEN candles that were there SHALL keep their price while the link is valid, others and those of an expired link SHALL have the price of now, which is what the form shows; the link SHALL be valid for 30 days again when something changed or it had expired; the private data SHALL be the ones of the form; saving without changing anything SHALL renew an expired link
17. WHILE a change or a loss has no end the card SHALL say "Esperando o CRM", and another change or loss SHALL be refused with 409 `crm_waiting`; IF an order of the sale is there when a retry is due THEN it SHALL end without asking, saying that the customer went on
   - "Deixar para lá" → not asked again, saying that the CRM may already have done it when a try had no answer
   - refused in a retry → the card says "O CRM recusou a mudança" and why, until somebody says "Entendi", or asks for something else

### S5: the customer gave up (P1)

18. WHERE it is on, WHILE a sale waits for its customer, "O cliente desistiu…" SHALL be in its menu and its dialog, and letting its card go on "Cancelamento" SHALL open the same question: it says that the CRM marks the sale as lost, that only there it is opened again, and, when it was received, that the money has to go back; nothing happens before "Marcar como perdida"
19. WHEN superbaileys answers `applied: true` THEN the page SHALL say so and the card SHALL say "Saindo do quadro: perdida no CRM" until `sale.lost` comes, for an hour at most, and is never asked again; `sale.lost` before the answer SHALL finish it; the rest as today: it leaves the board, or waits for the money to go back
   - a `sale.won` that changes the terms while the loss waits → it ends without asking, and the card says that the sale changed in the CRM
   - `422 sale_already_paid` → its message; silence → 10 and 17

### S6: the rest of the panel follows

20. The board, its counts and filters, and the list SHALL have the requests that wait or were refused: in "Todos" and "Do CRM", the refused in "Com problema" too, and in the list also by name, WhatsApp or email; "Integração" SHALL list each request by its id with how it went, and say whether this is on

21. IF the sale comes with another WhatsApp or email than the typed one, or another first name, THEN no link SHALL be sent, no order made, and the private data SHALL not be in the link nor used by it; the card and the dialog SHALL say "O CRM tem outro contato", with what was typed, and ask: "É a mesma pessoa" uses the data, and completes it as in 7, and "É outra pessoa" erases it
   - only capitals, accents or a longer name with the same first one → the same; what was typed was empty → the same

## Out of scope

| Excluded | Why |
| --- | --- |
| Turning it on | superbaileys' phase 3 is not live; the owner says when |
| Changing a sale while its order waits for payment | the design gives that card only "Cancelar pedido" and "Já recebi"; once canceled, the sale is changed |
| Changing a sale that was received | the design: "“Editar venda” usa o mesmo formulário até o pagamento" |
| "Pagamento" in "Editar venda" | the sale could be paid twice while the CRM does not answer; "Já recebi" is beside it and stops the payment at once |
| Correcting a contact | the CRM owns it |
| An email to the team when superbaileys answers 400, 401 or 404 | the person who clicked sees it at once, and a retry leaves a red card |
| Opening a lost sale again | the contract: only there |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| The price of candles that were already in a changed sale | kept while the link is valid | it is what was agreed with the customer, and the CRM has no prices | y - user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes" |
| How much of the CPF the link shows | its middle digits | the link is forwarded; the address is already in the page of an order | y - user delegated, as above |
| For how long the store asks | 3 days | what it does with the orders | y - user delegated, as above |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 what he asked: "Consigo adicionar um botão para adicionar os pedidos, um novo pedido, pelo painel do site mesmo? Talvez pelo CRM ser dono dos pedidos, enviar via API? E atualizar ali depois. É mais pra facilitar. Já mande com todos os campos." - criteria 2, 3, 14, 15
- Q2 build it in phases: "Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado" - all criteria
- Q3 what superbaileys has, 2026-12-22, 19:10 in São Paulo: "As mensagens já podem ser ligadas. O "Novo pedido" ainda não: a fase 3 está na fila de publicação, e avisamos quando estiver no ar." - criterion 1

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| Nothing for a contact that is known | a list under the field | y - the design's text: "Ao digitar um WhatsApp ou nome que a loja já conhece, o resto se preenche", AD-056 |

## Sources

- https://claude.ai/artifact/GHjTFZtjaEi2BXBZHbNbEC, 2026-12-22 - binding - "Novo pedido", "Arrastar", the table of buttons
- `prompt-final-superbaileys-pedidos-e-mensagens.md`, in the project's files, 2026-12-22 - binding - the closed contract, sections 4, 5 and 8
- ![novo](captures/novo.png) - binding - the form
- ![sale](../orders-board/captures/sale.png) - binding - "Editar venda", "O cliente desistiu…"
- ![board](../orders-board/captures/board.png) - binding - "Novo pedido" at the top
- ![mobile](../orders-board/captures/mobile.png) - binding - "+" at the top
- Renato, 2026-12-21 - the standing mandate - "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
