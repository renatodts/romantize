# One board for orders and sales

**Approved**: not given for this plan, which the owner has not read. He approved the design it builds ("Ficou muito bom", 2026-12-22) and its construction, on the condition that Claude approved the other side's answers, which happened on 2026-12-22: "Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado". It is built under that and his standing mandate, quoted in Sources
**Settled mid-build:** none by him. S1 to S5 went in one commit: taking the old lists away breaks the old pages, so the board, the dialogs and the phone could not land apart
**Review:** sent at a42a065
**Fix pass:** done - the eight findings: the link to pay ends with the time or the sale (6), every open page of the list is read again (16), "Não poste com ela" comes first (9), a begun label can be canceled without its price (12), the invoice mark is on every paid order (12), "Já recebi" of an order names no amount (19), every button that writes says to whom (18), a sale with a problem offers "Já recebi" (19). The rows of the captures: spacing, shade, radio, menu of the arrow, phone boxes, tabs and short texts. The rest is in Differences from the source
**Break the plan:** round 1 - critical: 1, high: 6 - an order whose customer asked to cancel could still be prepared, labelled and sent from an old page: now the API refuses it (31). A sale whose order was canceled had no column (2). A refund that is stuck was nowhere: now it is in Cancelamento and counted (3, 30). A label being canceled offered to be printed, and a canceled order with a label offered "Pacote voltou" (9). "Lembrar" and "Enviar link" were offered when the link cannot be used (9). The oldest sales were cut from the board, and forgotten ones never left it (2, 4). A label taken over by hand looked automatic (9)

## Problem

The team follows one purchase in two pages. A sale won on WhatsApp is in "Vendas do WhatsApp", and once its customer completes it, it is in "Pedidos"; whoever attends has to know which page to open. A paid order shows up to six buttons of the same weight, so the next step has to be remembered. Both lists say nothing of when an order has to leave, and neither works well with one hand on a phone. The owner gives no number for the cost; his words are "remodelando [...] a experiência de Vendas e Pedidos do painel em uma única página 'Pedidos' unificada".

When this ships, the team opens "Pedidos" and sees every purchase that is under way, from the sale nobody completed to the delivery, in the column of who has the ball, with one main button that is the next step, on a computer and on a phone.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| A purchase that waits for somebody is on no column | the column is one SQL rule (`columnOf` for orders, `order_id IS NULL` for sales), counts are of everything, and a test walks every state | 2, 3, 4 |
| Moving or opening a card charges, refunds, cancels or emails without a person confirming | what a card may do at once is only "Preparar" and the invoice mark; every other step opens its form (`moveOf`, tested), and no route does more than before | 14, 15 |
| An order being canceled is prepared or sent by mistake | `startPreparing`, `markSent` and `buyLabel` refuse it under the lock of the order; it leaves its column for "Cancelamento" | 3, 9, 31 |
| The CPF reaches the board or the list | the query of the cards does not read it | 6 |
| Someone outside the team reads names, addresses or the payment link | the routes are under `/api/admin`, behind `onlyStaff` | 7 |
| The link that pays an order is given when it can no longer be paid | `payLink` is null unless the order waits for payment and no card is in review | 6 |

## External behavior

None - no third party is called in a new way. "Enviar" opens `wa.me` with the text typed, as the panel does today.

## Shape

It reuses the steps of `progress.ts`, `labels.ts`, `cancel.ts`, `refunds.ts` and `sales.ts`; what reads and shows them is new, and three steps gain one refusal. The column, what needs attention, the deadline and the search run in the API and are tested there. Which button a card shows, what each move does and the words run in `card-words.ts`, tested by the unit tests of the site.

1. the panel opens `/admin/pedidos` -> `GET /api/admin/board` -> `board.ts` (new, door 1)
2. `board.ts` (new) - reads `orders` with `columnOf`, over the SQL rules of `team-orders.ts` and `orders.ts` (exists), and the sales that have no order through `team-sales.ts` (exists)
3. `board.tsx` (new) - draws the columns, or the list from `GET /api/admin/board/list`; asks again every 20 seconds
4. `card-words.ts` (new) - from the facts of a card, says its line, its main button, its menu and each move
5. a step -> `POST /api/admin/orders/:number/<step>` or `/api/admin/sales/:id/<step>` (exists), and the board is asked again
6. `/admin/pedidos/:number` and `/admin/pedidos/venda/:id` (door 2) open the dialog over the board

```mermaid
sequenceDiagram
    participant P as board.tsx
    participant W as card-words.ts
    participant B as board.ts
    participant T as team-sales.ts
    participant S as /api/admin/orders/:number/<step>, /api/admin/sales/:id/<step>
    P->>B: 1. GET /board
    B->>T: 2. the sales without an order
    B->>B: 2. columnOf, the deadline, what needs attention
    B-->>P: 3. cards
    P->>W: 4. main button, menu, moves
    P->>S: 5. a step, at once or after its form (6)
    S-->>P: the order as it is now, in /admin/pedidos/:number or /admin/pedidos/venda/:id
    P->>B: 1. GET /board again
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "waits for the team" (`waits`) also counts a lost sale whose money was received and a refund stuck for a day; read by the start page and the menu |
| stored data | nothing to migrate |
| readers | the start page's count; the menu's badge |
| shared code | `startPreparing`, `markSent` (`progress.ts`) and `buyLabel` (`labels.ts`) refuse an order in cancellation with 409 `asked_to_cancel` - callers: `team-routes.ts`. `GET /api/admin/orders` and `GET /api/admin/sales`, the lists, end - callers: `routes/admin/orders.tsx`, `routes/admin/sales.tsx`, `store.testing.ts`. `readTeamOrder` gains `card` and `sentAt`; `readTeamSales` gains the email and the end of the link - callers: `team-routes.ts`, `team-sales.ts`. `warnOfSale` links to the sale - callers: `sales.ts`. The menu of the panel becomes a narrow rail on this page only |

```mermaid
erDiagram
    won_sales |o--o{ orders : "becomes"
    orders ||--o{ shipments : "goes in"
    orders ||--o{ payments : "is paid by"
    payments ||--o| refunds : "goes back in"
```

New: nothing - read only.

```mermaid
stateDiagram-v2
    state "Aguardando cliente" as customer
    state "A preparar" as paid
    state "Em preparo" as preparing
    state "Enviado" as sent
    state "Concluído" as done
    state "Cancelamento" as canceling
    state "só na Lista" as off
    [*] --> customer : sale won, or order made
    customer --> paid : payment confirmed
    customer --> off : canceled, sale lost, or 24 h after the time to pay
    paid --> preparing : Preparar
    preparing --> sent : posted, or sent by hand
    paid --> sent : sent by hand
    preparing --> done : picked up
    sent --> done : delivered
    sent --> preparing : the parcel came back
    done --> sent : delivery undone
    done --> off : end of the 7 days
    paid --> canceling : customer asked
    preparing --> canceling : customer asked
    sent --> canceling : customer asked
    done --> canceling : customer asked
    canceling --> paid : customer keeps it
    canceling --> off : canceled, returned and paid back
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/admin/board` | `show` | `cards`, `counts` of each column, `waiting` | 200, 401, 403, 503 `store_off` | the team |
| `GET /api/admin/board/waiting` | - | `waiting` | 200, 401, 403, 503 | the team |
| `GET /api/admin/board/list` | `show`, `q`, `after` | `cards`, `more` | 200, 401, 403, 503 | the team |
| `GET /api/admin/sales/:id` | - | `card`, `history` | 200, 401, 403, 404, 503 | the team |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. the column is computed and never stored | `columnOf`: a SQL expression over `orders`; no column or status is added | a stored `board_column`: it can disagree with the dates that the emails, the customer's page and the CRM read |
| 2. addresses that go in emails | `/admin/pedidos/<number>` stays; a sale is `/admin/pedidos/venda/<uuid>`; `/admin/vendas` leads to the board | `?venda=<id>`: a filter and an open sale would share the query, and closing would have to know which part to erase |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the board shows every purchase that is under way (P1)

The team opens "Pedidos" and finds each purchase in its column.

**Acceptance Criteria**

1. WHEN someone of the team opens `/admin/pedidos` on a computer THEN the system SHALL show the columns "Aguardando cliente", "A preparar", "Em preparo", "Enviado" and "Concluído", each with its count, as in `.specs/features/orders-board/captures/board.png`
2. The board SHALL place each purchase by this rule
   - sale that no order paid and that has no order waiting for payment, whatever became of its old orders → Aguardando cliente, as a sale, until 7 days after its link ended; then only in the list. One whose money was received stays; order that waits for payment → Aguardando cliente, as an order, and its sale is not shown apart
   - order of the site that was not paid in time → Aguardando cliente for 24 hours, unless the same email made another order after it; then only in the list
   - paid → A preparar; preparing, with or without a label → Em preparo; sent or not delivered → Enviado
   - delivered or picked up → Concluído while the customer can still give up by law (the 7th day after, in São Paulo), then only in the list
   - canceled with nothing pending, and lost sale with no money received → only in the list
3. WHERE there is something in it, the board SHALL show "Cancelamento": an order whose customer asked to cancel, a canceled one whose money a person has to return, one whose refund did not end in a day, a canceled one whose parcel or label is still out, and a lost sale whose money was received
4. The board SHALL order each column by what needs attention first (delivery that failed, candles missing, label refused, sale that changed after it was paid, sale whose candles ended or left the site), then by the oldest. The count SHALL be of everything in the column, and IF there are more than 200 cards THEN the column SHALL say that the others are in the list
5. The board SHALL give each paid order that was not sent its deadline: the day of the payment, in São Paulo, plus the working days of preparation in "Envio"
   - paid on Friday 23:30 with 3 days → Wednesday; paid on Saturday with 0 days → Monday; no preparation time set → no deadline
6. The card SHALL carry the customer's name, WhatsApp, email, candles, total, and whether it came from the site or the CRM, and never the CPF; and the link to pay only while the order can be paid
7. IF whoever asks is not of the team THEN the routes SHALL answer 401 or 403, and with the store off, 503 `store_off`
8. WHILE the page is open and visible, the board SHALL ask again every 20 seconds, and WHEN an order was paid since the last answer it SHALL say "Pedido N foi pago."; IF an answer does not come THEN what is on the page stays

### S2: each card has one next step, and opens (P1)

The team does the next step from the card or from the dialog.

9. The card SHALL show one main button, by its situation
   - sale to complete: "Enviar link"; order to pay: "Lembrar"; paid: "Preparar"; preparing without a ready label: "Enviar"; label ready: "Imprimir"; label being canceled: none, and the line says not to post it; pickup being prepared: "Já retirou"; sent with a label that is still followed: none; sent by hand, or with a label that someone took over: "Já chegou"; not delivered: "Resolver"; delivered: none
   - site order not paid in time: "Escrever", with a text that offers the purchase again; card in review: none; sale whose link ended or whose candles cannot be sold: "Resolver", which says what to do
   - customer asked to cancel: "Decidir"; then money to return: "Já devolvi"; then parcel out: "Pacote voltou"; label of a canceled order still out, or refund stuck: none, and the line says it
10. WHEN someone uses "Preparar" THEN the order SHALL go to "Em preparo" at once, with a message; every other main button of the team SHALL open the dialog at that step
11. WHEN someone opens a card THEN the system SHALL show its dialog, with its own address, as in `.specs/features/orders-board/captures/modal.png` for an order and `.specs/features/orders-board/captures/sale.png` for a sale; opening that address directly SHALL show the dialog over the board, and closing SHALL keep the filter, the search and the list
12. The dialog SHALL do inside it, without another window over it, all that the page of the order does today: invoice, label (price before buying, key of the invoice when it is issued), sending by hand, correcting it, delivery and its undoing, parcel back, cancellation by who pays what, request to cancel, keeping the order, and refund done by hand
13. WHEN someone opens "…" on a card THEN the system SHALL show each destination and what it does, and the other actions of that situation; in the dialog "Mover para…" SHALL show the destinations
14. The moves SHALL be: A preparar to Em preparo, at once; to Enviado, opens the sending; pickup to Concluído, confirms; Enviado to Concluído, confirms, and to Em preparo, confirms that the parcel came back; Concluído back to where it was, confirms; sale to A preparar, opens "O dinheiro já entrou?"; unpaid order that came from the CRM to A preparar, the same; any living order to Cancelamento, opens the cancellation; Cancelamento back to where it was, confirms, only before canceling
15. IF a move does not fit THEN the menu SHALL show it off with the reason: a site order that was not paid says "O pagamento é confirmado sozinho."
16. IF someone else changed the order before THEN the step SHALL be refused as today, and the card and the dialog SHALL show how it is now

### S3: sales, WhatsApp and the name CRM (P1)

The team attends from the card.

17. The card and the dialog SHALL show the WhatsApp as `(48) 99999-0010`, or the email when there is no WhatsApp
18. WHEN someone uses "Enviar link" or "Lembrar" THEN the system SHALL open WhatsApp with the text ready: the link of the sale, or until when the order is reserved and its link to pay; the arrow beside it SHALL offer the email, when there is one, and "Copiar o link". Without a WhatsApp, the main button SHALL be the email
19. WHEN someone uses "Já recebi" in a sale, or in an unpaid order that came from one, THEN the system SHALL ask first, and do what "Vendas" does today
20. WHEN an address of `/admin/vendas` is opened THEN the system SHALL lead to the board, showing what came from the CRM; the emails about a sale SHALL open that sale, or its order when it has one
21. The panel and the emails to the team SHALL say "CRM", and never "superbaileys"
22. IF a sale changed in the CRM after its order was paid THEN the card of the order SHALL say so, and the dialog SHALL explain it

### S4: the list and the search (P2)

23. WHEN someone chooses "Lista" THEN the system SHALL show every order and every sale without one, the newest first, 30 at a time with "Ver mais", none twice, canceled, expired and lost ones included
24. WHEN someone searches THEN the list SHALL show the orders and sales with that number, name, email or WhatsApp, however it is typed (accents, capitals), in every state
25. WHEN someone chooses "Com problema", "Do site", "Do CRM" or "Retirada" THEN the board SHALL show only those, with their counts; the list has "Para cuidar", "Concluídos", "Cancelados" and "Sem pagamento" too
26. IF a column, a filter or a search has nothing THEN the system SHALL say so in it

### S5: the phone (P1)

27. WHILE the window is narrower than 1024 px the system SHALL show one column at a time, with the columns as tabs with counts, as in `.specs/features/orders-board/captures/mobile.png`; WHEN someone slides sideways THEN the tab SHALL change
28. WHEN the page opens on a phone THEN the first tab SHALL be Cancelamento if there is one, else the first of A preparar, Em preparo and Enviado with something to do, else the first with a card
29. WHEN someone opens "…" on a phone THEN the menu SHALL rise from the bottom; WHEN someone opens a card THEN it SHALL fill the screen, with the main button fixed at the bottom
30. The menu of the panel SHALL show on "Pedidos" how many purchases wait for the team, the same number as the start page

### S6: nothing leaves after a request to cancel (P1)

31. IF the customer asked to cancel and nobody decided THEN preparing, buying a label and sending by hand SHALL be refused with 409 `asked_to_cancel`, changing nothing and paying nothing, and the page SHALL say why
   - the parcel had already left: "O pacote já saiu", in the decision, records it with the same form, and SHALL be accepted; correcting the code of one already sent SHALL be accepted
32. WHILE a dialog is open the system SHALL refresh it with the board, without losing what is typed

## Out of scope

| Excluded | Why |
| --- | --- |
| Dragging, "Desfazer", back to "A preparar", "Já conferi", editing a message, email sent by the store, record of what was sent | phase 3, the next plan |
| Sending through the CRM, "Ver conversa" | phase 4 |
| "Novo pedido", "Editar venda", "O cliente desistiu" | phase 5; the menu says to mark the sale as lost in the CRM |
| A stage "Pronto para retirar" | question 3 of the design: not for now |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| To complete and to pay share a column; an unpaid order stays 24 hours; no "Pronto para retirar" | the "Sugestão" column of the design | the design says "A construção segue a coluna Sugestão. Você pode mudar qualquer uma depois", and he approved it | y - user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes" |
| Holidays in the deadline | counted as working days | no calendar of holidays in the store; the date errs to the early side | y - user delegated, as above |
| The narrow menu | only on "Pedidos" | the capture draws it there, and the other pages have room for the names | y - user delegated, as above |
| Email in this phase | opens the email program with the text ready | the store sends it itself in the next phase | y - user delegated, as above |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 What the design left to him: "Ficou muito bom" and "Se você aprovar tudo, comece a construir" - criteria 1 to 30
- Q2 The WhatsApp on the cards: "Nos botões de enviar pelo WhatsApp, e nos cards do pedido, mostrar o número do whatsapp do cliente/contato [...] deixar a opção de envio via e-mail, naquele icon estilo caret-down, ao lado do envio pelo whats. O whats não terá caso não tenha número do whats daí, tendo apenas email" - criteria 17, 18

## Differences from the source

The phases of the design, which the owner approved, leave these for later:

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Novo pedido", "Editar venda", "O cliente desistiu…" | nothing | y - phase 5 of the approved design, AD-056 |
| The arrow beside the number, "Ver conversa" and "pelo CRM" | nothing; WhatsApp opens as today | y - phase 4 of the approved design, AD-056 |
| "Link enviado hoje, 10:32" and its line in the history | "Falta completar" | y - phase 3 of the approved design, AD-056 |
| "Voltar para A preparar" in the menu | the destination off | y - phase 3 of the approved design, AD-056 |
| "Email, pela loja" | only the address; it opens the email program | y - phase 3 of the approved design, AD-056 |
| Orange and red as brown | `#a8573c` and `#b3261e` | y - the source of the design, `mock.html`, has these two; the image lost them when it was saved with few colors, AD-057 |
| The menu of the arrow pushes the next box | it opens over it | y - AD-057 |
| "Cancelamento" drawn alone, 300 px wide | with six columns in 1280 px, long words break and a long button has its own row | y - AD-057 |
| The order open on a phone without email and CPF | with them, because the page of the order had them | y - AD-057 |
| Cards of a column newest first, in the sample | oldest first | y - the text of the design: "problemas primeiro, depois o mais antigo", AD-056 |

## Sources

- https://claude.ai/artifact/GHjTFZtjaEi2BXBZHbNbEC, 2026-12-22 - binding - the design: columns, buttons, moves, words
- ![board](captures/board.png) - binding - the board on a computer
- ![modal](captures/modal.png) - binding - an order open
- ![sale](captures/sale.png) - binding - a sale open
- ![cancel](captures/cancel.png) - binding - the column Cancelamento and the decision
- ![mobile](captures/mobile.png) - binding - the phone: column, menu, order open
- Renato, 2026-12-22 - binding - "Escreva um documento de exploração remodelando, com mockups básicos, a experiêcia de Vendas e Pedidos do painel em uma única página "Pedidos' unificada, tanto de pedidos quanto vendas em um único fluxo kanban, onde é possível arrastar ou abrir para ver mais em modal, e responsivo pra mobile. Deixe a experiência de atendimento, os botões, os componentes e recursos, propícios para uma experiência fluída. Repense todos os fluxos, onde encaixar cada botão nos fluxos individuais, agora que temos integração com o SuperBaileys. No painel chame o SuperBaileys de CRM apenas."
- Renato, 2026-12-21 - the standing mandate - "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
