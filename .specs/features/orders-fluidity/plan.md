# Drag, undo and ready messages on the board

**Approved**: not given for this plan, which the owner has not read. He approved the design it builds ("Ficou muito bom", 2026-12-22) and its construction in phases ("Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado"). It is built under that and his standing mandate, quoted in Sources
**Settled mid-build:** nothing by the owner. Claude, under the mandate: an email that was no longer needed, such as a reminder of an order that was paid, is told in the history and does not mark the card (16)
**Review:** sent at 7580d5d
**Fix pass:** done - Esc in a drag no longer opens the card; several cards can be moved at once; "Desfazer" of the invoice is refused once the order went on; an email about a sale that was completed, or an order that was canceled or delivered, does not leave; the borders, the width of the card in the air, the menu and the spacing follow the captures, and the pencil left the message
**Break the plan:** round 1 - critical: 0, high: 5 - a reminder by email could leave after the payment, because only the queue was checked: what it is about is looked at again when it leaves (16). The refusal of a WhatsApp message came after WhatsApp was open: an empty tab opens with the click and goes there only after the API agreed (13, 15). Warnings from before this version were lost or could not be checked: the migration marks them (20). A change that was checked, went back and came again was silent: going back forgets what was checked (21). "Link enviado" stayed after the telephone was corrected: the record keeps to whom it went (18)

## Problem

The board shows where each purchase is, and moving one still takes a menu. A preparation started on the wrong order cannot be taken back, by any means. A sale that changed in the CRM after it was paid keeps its warning for ever, so the team learns to ignore it. Only two situations have a ready message; the others open an empty conversation. An email leaves through the program of whoever attends, from their own address. And nobody can tell whether a colleague already sent the link, so a customer gets it twice or never. The owner gives no number for the cost; his words are "propícios para uma experiência fluída" and "onde é possível arrastar".

When this ships, the team drags a card and each column says what will happen before it is let go, takes back a wrong step with one touch, sends the right words for each situation by WhatsApp or by the store's own email after reading them, and sees on the card and in its history what was already sent, by whom and how.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Letting go of a card charges, refunds, cancels or writes to a customer | a drop does what `moveOf` says and nothing else: `now` is only starting or taking back the preparation, and every other verdict opens a step that asks | 6, 7 |
| An email leaves without a person having read it | only the button of the box that shows the text sends it; choosing "Email" anywhere only changes that box | 12, 13 |
| Two clicks, or a repeated request, send two emails | the id of the message comes from the page, is the primary key of `purchase_messages` and is in the key of the outbox | 14 |
| A reminder to pay reaches someone who paid, or whose time ended | the API works out the situation again, under the lock of the purchase, and refuses a message of another one before WhatsApp opens; `sendEmails` looks again before each try, and an email never leaves after 10 minutes or after the time to pay | 13, 15, 16 |
| An email goes to an address that somebody typed | the API takes no address: it uses the one of the order or of the sale | 13 |
| The preparation is taken back with a label that can still be posted | `startPreparing` looks for a live parcel under the lock of the order and refuses | 2 |
| "Já conferi" hides a change that nobody saw | it is about the version that was on the page, and another version refuses it; a later change that says something else warns again | 20, 21 |
| Someone outside the team sends an email in the name of the store | the routes are under `/api/admin`, behind `onlyStaff` | 17 |
| An email of a test order reaches a customer | `sendEmails` holds back what was written in test for whoever is not of the team, as today, and the history says so | 16 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Resend sends one email for each `idempotency-key`, for 24 hours | doc | https://resend.com/docs/dashboard/emails/idempotency-keys; `outbox.ts` already relies on it, and this adds only messages with another key |
| A tab opened with the click can be sent to another address after an answer; one opened after the answer can be blocked | doc | https://developer.mozilla.org/docs/Web/API/Window/open. If the browser gives no tab, the page shows a link to WhatsApp instead |
| `https://wa.me/<number>?text=` opens WhatsApp with the text typed and sends nothing by itself, and says nothing back | doc | https://faq.whatsapp.com/5913398998672934; the panel uses it today. So the store only knows that it was opened, and the page offers "Não enviei" |

## Shape

It reuses `moveOf` for what a drop does, the outbox for the emails, `progress.ts` for the steps and `admin_log` for who did what. The situation of a message (`messageKind`) runs in `packages/core`, where the page and the API ask the same function and tests reach it; what a drop does and every text run in `card-words.ts`, tested; the lock, the record and the refusals run in the API, tested.

1. a card is dragged -> `use-drag.ts` (new) - follows the pointer, and `board.tsx` (exists) asks `moveOf` in `card-words.ts` (exists) what each column does
2. let go -> `use-acts.ts` (exists) for what happens at once, or the address of the dialog at a step
3. "Desfazer" or a move back -> `POST /api/admin/orders/:number/preparing` with `started: false` -> `progress.ts` (exists)
4. the box of a message -> `write-box.tsx` (new) - shows the text, which can be changed; for WhatsApp, an empty tab opens with the click
5. -> `POST /api/admin/orders/:number/messages` or `/api/admin/sales/:id/messages` -> `writing.ts` (door 1) - locks, asks `messageKind` (new), adds the link, records it, and queues the email in `outbox.ts` (exists); after the answer the tab goes to WhatsApp, and after a refusal it closes
6. `sendEmails` in `outbox.ts` (exists) sends it, or gives it up after its time
7. "Já conferi" -> `POST /api/admin/orders/:number/checked` -> `sales.ts` (exists)
8. the cards and the histories read the messages through `team-orders.ts` and `team-sales.ts` (exists)

```mermaid
sequenceDiagram
    participant P as board.tsx, use-drag.ts
    participant W as card-words.ts
    participant A as use-acts.ts
    participant B as write-box.tsx
    participant G as progress.ts, sales.ts
    participant M as writing.ts
    participant O as outbox.ts
    P->>W: 1. moveOf, for each column
    P->>A: 2. at once
    A->>G: 3. start or take back
    P->>B: 2. or opens the step
    B->>M: 4, 5. id, kind, channel, text
    M->>M: 5. lock, messageKind, record
    M->>O: 5. queue, only for email
    O-->>O: 6. sent, or given up after 10 minutes
    A->>G: 7. checked, with the version seen
    participant R as team-orders.ts, team-sales.ts
    M-->>R: 8. the messages
    R-->>P: 8. the card and its history
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a sale that "changed after it was paid" stops asking for attention once someone checked it (`saleChanged`, read by `needsLook`, the filter "Com problema" and the card). For superbaileys, `changed_after_order` stays as the contract says, until the sale comes back to what was paid |
| stored data | new table `purchase_messages`; new nullable columns `outbox_emails.send_until`, `won_sales.late_terms`, `won_sales.checked_terms`. A sale that is already marked as changed gets `late_terms = ''`, a change of which nobody knows the terms and nobody checked |
| readers | the card, the dialogs, the history. `integration/orders.ts` tells superbaileys that a stage went from `preparing` to `paid`, which the contract allows (`stage` is how it is now) |
| shared code | `startPreparing` takes a body - callers: `team-routes.ts`. `queueEmail` takes a limit - callers: `announce.ts`, `sale-emails.ts`, `account/`, unchanged because it is optional. `settle` and `tieOrder` in `sales.ts` keep what differs - callers: in the same file, `payments.ts`. `forget-test-orders` erases the messages of test - caller: `test-orders.ts`. `BoardOrder` gains `trackLink`, `emailFailedAt` and `sale.version`, and `BoardSale` gains `linkSentAt` and `emailFailedAt`; `readTeamOrder` and `readTeamSale` gain `messages` |

```mermaid
erDiagram
    won_sales |o--o{ purchase_messages : "was written about"
    orders |o--o{ purchase_messages : "was written about"
    user ||--o{ purchase_messages : "sent"
    purchase_messages ||--o| outbox_emails : "leaves by, when it is an email"
```

New: `purchase_messages` and its relations; the one with `outbox_emails` is by key, `message:<id>`. One-way constraints: exactly one of `order_id` and `sale_id` (door 1).

States of a message:

```mermaid
stateDiagram-v2
    state "waiting" as waiting
    state "sent" as sent
    state "failed" as failed
    state "held" as held
    state "dropped" as dropped
    [*] --> sent : WhatsApp was opened
    [*] --> waiting : email queued
    waiting --> sent : the service took it, or simulated it
    waiting --> failed : 10 minutes without leaving
    waiting --> dropped : its purchase went on, or its time to pay ended
    waiting --> held : test order, and an address outside the team
    sent --> [*] : "Não enviei", only WhatsApp
```

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/admin/orders/:number/preparing` | `started`, true when absent | the order | 200, 401, 403, 404, 409 `not_now`, `asked_to_cancel`, `has_label` | the team |
| `POST /api/admin/orders/:number/checked` | `version`, `checked` | the order | 200, 400, 401, 403, 404, 409 `not_now`, `changed_elsewhere` | the team |
| `POST /api/admin/orders/:number/messages` | `id`, `kind`, `channel`, `text` | the order | 200, 400 `invalid`, 401, 403, 404, 409 `not_now` | the team |
| `POST /api/admin/sales/:id/messages` | the same | the sale | 200, 400 `invalid`, 401, 403, 404, 409 `not_now` | the team |
| `DELETE /api/admin/messages/:id` | - | `{}` | 200, 401, 403, 404, 409 `not_now` for an email | the team |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. where a sent message is kept | `purchase_messages (id uuid primary key, order_id uuid references orders, sale_id uuid references won_sales, kind text, channel text check in ('whatsapp','email'), recipient text, user_id text references "user", created_at)`, with exactly one of the two purchases. `recipient` is the telephone or the email it went to, erased with the person. The state of an email is read from the outbox and not copied. The text is not kept: in WhatsApp it can still change before it is sent, and the email is in the outbox | a line in `admin_log`: it has no state, and the messages through the CRM, in phase 4, need one for each message |
| 2. what was checked of a sale that changed | `won_sales.late_terms`: what the last version says, when it differs from what was paid, or `lost`; `won_sales.checked_terms`: the ones someone checked. It asks for attention while they differ; when `late_terms` goes away, so does `checked_terms` | clearing `late_at`: the next message of the CRM about the same sale, for a new telephone, would warn again |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a wrong step is taken back (P1)

The team starts the preparation of the wrong order and undoes it.

**Acceptance Criteria**

1. WHEN someone uses "Voltar para A preparar", in the menu of a card or in "Mover para…", on an order in preparation THEN it SHALL go back to "A preparar" at once, with its line in the history, and no email leaves
2. IF the order has a label that was not canceled, or being canceled THEN taking the preparation back SHALL be refused with 409 `has_label`, and the menu SHALL show the destination off, with "Cancele a etiqueta antes."; IF its customer asked to cancel THEN 409 `asked_to_cancel`; from any other stage, 409 `not_now`; an order that is already there changes nothing and is accepted
3. WHEN a preparation starts or is taken back at once, or the invoice mark changes from a card THEN the message on the page SHALL offer "Desfazer", for 8 seconds, and using it SHALL do the opposite; IF somebody went on with the order meanwhile THEN it SHALL be refused and the page SHALL say why and show how it is

### S2: a card is dragged (P1)

The team moves a purchase with the mouse.

4. WHILE a card is in the air, on a computer, the board SHALL show it tilted under the pointer, its place faded, and over every other column what happens there, as in `.specs/features/orders-fluidity/captures/drag.png`; "Cancelamento" SHALL appear for as long as it lasts
5. The words of each column SHALL be the ones of the capture for a paid order, and each refusal SHALL say its reason: never back to the customer, "Não volta"; what only comes later, "Ainda não"
6. WHEN someone lets go over a column that changes at once THEN the card SHALL be there at once, and go back if the API refuses; over one that opens a step THEN the dialog SHALL open at that step, and closing it SHALL leave everything as it was; over one that refuses, over its own, outside, or with Esc THEN nothing SHALL change
7. The moves SHALL be exactly those of the menu, by the same function, and no drop calls a route other than `preparing`
8. A press that does not move more than 6 pixels SHALL stay a click, and letting go after a drag SHALL not open the card; a press on a button of the card SHALL not drag; a finger SHALL scroll, and never drag
9. WHILE a card is in the air near the left or right edge of a board that does not fit THEN the board SHALL scroll; IF the card is no longer on the board after an answer THEN the drag SHALL end with nothing done

### S3: a ready message for each situation (P1)

The team reads the message, changes it if it wants, and sends it.

10. The system SHALL have one message for each situation, and `messageKind` SHALL say which
    - sale to complete, link that works → `link`; order that can be paid → `pay`, "Seu pedido 1052 está reservado até as 15h40. Para pagar, é só abrir este link"; site order not paid in time, still on the board → `expired`; pickup in preparation → `pickup`, "Seu pedido 1045 está pronto. Qual dia e horário ficam bons para retirar?"; sent → `sent`, "Seu pedido 1040 está a caminho. Acompanhe por aqui"; not delivered → `undelivered`, "A transportadora não conseguiu entregar o pedido 1041. Podemos conferir o endereço?"
    - everything else, and any order whose customer asked to cancel → `talk`, which only says what it is about
11. WHEN someone uses "Enviar link", "Lembrar", "Escrever" or the icon of the conversation on a card THEN the dialog SHALL open with that message; the arrow beside the first ones SHALL open it with WhatsApp or email chosen, or copy the link
12. The box SHALL show the text, which can be changed there, and the link below it, which cannot; the button SHALL say where it goes, and the arrow SHALL change between WhatsApp and "Email, pela loja" and copy the link, as in `.specs/features/orders-fluidity/captures/sale.png`. Without a WhatsApp there SHALL be only the email. WHEN the board is read again THEN what was typed SHALL stay
13. WHEN someone sends by email THEN the store SHALL send it from its own address to the one of the purchase, with the text, the link as a button and where to answer; WHEN by WhatsApp THEN it SHALL be recorded, and only then open in another tab with the text and the link, and the page SHALL offer "Não enviei", which takes the record away
    - text empty or over 2000 characters → 400; a `talk` by email that nobody wrote anything in → the button is off
14. IF the same message is asked twice THEN one SHALL be recorded and one email SHALL leave
15. IF the purchase is no longer in the situation of the message THEN the API SHALL refuse it with 409 `not_now`, record nothing, send nothing and open nothing; `talk` is accepted in every situation that has a contact
16. IF an email did not leave in 10 minutes, or a reminder until the time to pay ended, or the order was paid or canceled meanwhile, or the sale of a link was completed or lost, THEN it SHALL never leave, and the history SHALL say that it did not; the card SHALL say it too, while nothing was sent after it, but for one that no longer had to leave because of what happened; in a test order, to an address outside the team, the history SHALL say that it was held back
17. IF whoever asks is not of the team THEN the routes SHALL answer 401 or 403

### S4: what was already sent, and what was already checked (P1)

The team sees what a colleague did.

18. WHEN the link of a sale was sent THEN its card SHALL say "Link enviado hoje, 10:32" where it said "Falta completar"; a problem of the sale comes before it, and one sent to a telephone or an email that is no longer the one of the sale does not count
19. The history SHALL say what was sent, how, by whom and when, "Link enviado por WhatsApp · Bia, hoje, 10:32", and the order that comes from a sale SHALL keep the messages of the sale; the box of a message SHALL say when that one was last sent
20. WHEN someone uses "Já conferi", on the card or in the dialog of an order whose sale changed in the CRM after it was paid, THEN the warning SHALL leave the card, the dialog and "Com problema", with its line in the history and "Desfazer", for a change of before this version too; IF the sale has another version than the one on the page THEN it SHALL be refused with 409 `changed_elsewhere`
21. WHEN the CRM sends the sale again with the same terms that were checked THEN nothing SHALL ask for attention and no email leaves to the team; with other terms, lost, or the checked ones again after it had gone back to what was paid, THEN the warning and its email SHALL come again

## Out of scope

| Excluded | Why |
| --- | --- |
| Sending through the CRM, "Ver conversa", "Não sabemos se saiu", the limit of new numbers | phase 4 of the approved design |
| "Novo pedido", "Editar venda", "O cliente desistiu"; dragging a sale to "Cancelamento" | phase 5; the column says to mark it as lost in the CRM |
| The time when the CRM sent the link (`linkSentAt`) | it does not say to which telephone; phase 4, with the messages of the CRM |
| Dragging with a finger, or changing the order inside a column | the design: "nada depende de arrastar" on a phone, and the order of a column is by need |
| Showing what changed in the sale | the design asks only for the warning and "Já conferi"; the CRM shows it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| The buttons of the card open the box, and do not open WhatsApp at once | one more touch, and the person sees the text and the number | the design: "uma mensagem pronta, que a pessoa vê antes de enviar"; it is also how phase 4 has to be, since the CRM sends without another screen | y - user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes" |
| "Já conferi" | takes the place of the main button until it is used | whoever prepares an order that changed without looking may send the wrong candles; the menu keeps every other step | y - user delegated, as above |
| Opening WhatsApp counts as sent | with "Não enviei" beside it | WhatsApp says nothing back | y - user delegated, as above |
| An email that did not leave in 10 minutes | is given up | the design gives this time to the messages through the CRM, "Assim um lembrete não chega depois do pagamento" | y - user delegated, as above |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 What the design left to him: "Ficou muito bom" and "Se você aprovar tudo, comece a construir" - criteria 1 to 21
- Q2 Email beside WhatsApp: "deixar a opção de envio via e-mail, naquele icon estilo caret-down, ao lado do envio pelo whats. O whats não terá caso não tenha número do whats daí, tendo apenas email" - criteria 11, 12

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Novo pedido", "Editar venda", "O cliente desistiu…" | nothing | y - phase 5 of the approved design, AD-056 |
| "pelo CRM" beside WhatsApp, "Ver conversa no CRM", the arrow beside the number | nothing; WhatsApp opens in another tab | y - phase 4 of the approved design, AD-056 |
| The link inside the text of the message | below the text, in the same box | y - so that changing the words never breaks the link, AD-058 |

## Sources

- https://claude.ai/artifact/GHjTFZtjaEi2BXBZHbNbEC, 2026-12-22 - binding - the design: "Arrastar", "Mensagens prontas", "Como a mensagem sai", "Já conferi"
- ![drag](captures/drag.png) - binding - a card in the air, and what each column says
- ![sale](captures/sale.png) - binding - the box of a message, the arrow, the history
- Renato, 2026-12-22 - binding - "Escreva um documento de exploração remodelando [...] em um único fluxo kanban, onde é possível arrastar ou abrir para ver mais em modal, e responsivo pra mobile. Deixe a experiência de atendimento, os botões, os componentes e recursos, propícios para uma experiência fluída."
- Renato, 2026-12-21 - the standing mandate - "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
