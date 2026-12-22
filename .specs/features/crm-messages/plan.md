# WhatsApp through the CRM

**Approved**: not given for this plan, which the owner has not read. He approved the design it builds ("Ficou muito bom", 2026-12-22) and its construction in phases ("Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado"). It is built under that and his standing mandate, quoted in Sources
**Settled mid-build:** none
**Review:** sent at fa4cbea
**Fix pass:** done - the 8 findings: `despite` no longer refuses after a message that did not leave; a retry follows the stage of the order; off shows no trouble and holds only 16 minutes; no conversation for a test order in the live store; a link that the CRM sent ends the warning; the host is part of the search for the conversation; "Integração" tells a 200 that did not send; the space above "Escrever". Two notes too: a 200 that is not JSON is silence, and the words for `store_changed` and `store_unavailable`
**Break the plan:** round 1, 2026-12-22 - 1 critical, 5 high, all taken: another message only after the 16 minutes in which the first can still leave (12, 13); the switch turned off closes what had no end (1); `unknown` in the direct answer is `unsure` (7); a test order in the live store never goes by the CRM (2); `linkSentAt` counts only for the number it was seen with (17); `contact.id` is never sent (5)

## Problem

The team writes to a customer from the panel, and WhatsApp opens in another tab, on whatever number that computer is signed in to. The message is not in the conversation that the rest of the team sees in the CRM, the store counts it as sent when it was only opened, and nobody can go from a purchase to its conversation. The owner asked for it: "enviar via SuperBaileys -> e ter um botão pra ver a conversa/chat externo lá no superbaileys". The source gives no number for the cost.

When this is turned on, the message leaves by the number of the store with one touch, stays in the conversation, and the card says whether it left, did not, or nobody knows; the number of the customer opens the conversation. While it is off, which is how it is published, the panel is exactly what it is today.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Two clicks, a repeated request or a retry send two messages | the id comes from the page, is the primary key of `purchase_messages` and is the `requestId` of every try; superbaileys sends one for each | 4, 9 |
| A colleague sends again while nobody knows if the first left | the API refuses another message of the purchase until the last one is known, or until 16 minutes after its click, when it can no longer leave, and then only for who says that they looked, naming it | 12, 13 |
| A message leaves later, after a refusal the team was told of | what was refused is finished, and no job looks at it again | 7 |
| A reminder leaves by a retry after the payment | each retry asks again whether what it tells still holds; if not, the store only asks how it ended once superbaileys can no longer send it | 10 |
| A message goes to another number than the one on the button | only the number goes, never the id of the contact, because superbaileys prefers the number of its own record when they differ | 5 |
| The text or the link of a purchase stays stored, or goes to a log | the request is kept only while its end is unknown, and emptied with it, or when its person is erased; logs and `integration_messages` get only its id | 11 |
| The panel leads to an address that is not of the CRM | the host is compared with the one of `INTEGRATION_URL` when it is read (AD-060) | 15 |
| Something changes for the team before superbaileys is ready | `INTEGRATION_MESSAGES=on` is the only thing that turns it on, and without it no route sends, no job asks, and no answer has an address of a conversation | 1 |
| A test order writes to a real customer | a test store speaks only to the superbaileys that is connected to a test store, which writes only to its list; a test order in the live store has only the ordinary WhatsApp | 2, 7 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `message.requested` with the same `requestId` never sends twice, and answers how it is now, at any time | vendor support | the closed contract, sections 4 and 6, accepted by superbaileys, 2026-12-22: "Repetido, devolve o estado de agora"; "Um `requestId` que vocês já receberam pode ser perguntado a qualquer momento, sem reenviar" |
| A request that arrives 10 minutes after its `timestamp` is refused with `422 expired`, and one in its queue fails with `expired` | vendor support | the same, section 6. The clocks may differ by up to 5 minutes, which is what a signature allows, so the store counts 16 |
| After `422`, `429` or `503` nothing was done; any other `5xx`, or silence, says nothing | vendor support | the same, sections 4 and 8 |
| `200` without `status` means that it does not know the request yet | vendor support | the same, section 4; repeated by the owner on 2026-12-22: "um 200 sem [...] `status` continua significando 'ainda não disponível'" |
| `message.changed` may come before the answer, twice, or out of order, and `sent` is worth more than `failed` | vendor support | the same, section 6 |
| A test store's requests write only to a list of numbers, else `422 test_number_only` | vendor support | the same, section 8 |
| superbaileys may read `/info` and `/products` while it answers | test | the request leaves outside a transaction; a test reads both from inside the simulated answer |

Nothing here was tried against the real superbaileys: its phase 2 is not live. That is phase 6 of the design, and why this is published off.

## Shape

It reuses `purchase_messages`, `messageKind` and the box of phase 3, the signature of `outbox.ts` and the round of `work.ts`. The rules run in `apps/api/src/store` and `apps/api/src/integration`, and every word of the page in `message-words.ts` and `card-words.ts`, all covered by Vitest.

1. the box, or its notice -> `POST /api/admin/orders/:number/messages` or `/sales/:id/messages` with `channel: "crm"` -> `store/writing.ts` (exists) - locks, checks, and writes the row with the request, in a transaction
2. after it, outside any transaction, `store/crm-messages.ts` (new) -> `integration/ask.ts` (door 2), which signs, waits 16 seconds and reads the body
3. `crm-messages.ts` turns the answer into a state, and stores it only if it says more than the one that is there (door 1)
4. `integration/inbox.ts` (exists) hands `message.changed` to the same function
5. `integration/work.ts` (exists), each round -> `crm-messages.ts` asks again about what has no end yet
6. out: `team-orders.ts`, `team-sales.ts` and `messages.ts` (exist) read the states and the address of the conversation

```mermaid
sequenceDiagram
    participant B as write-box.tsx
    participant W as writing.ts
    participant M as crm-messages.ts
    participant A as integration/ask.ts
    participant S as superbaileys
    participant I as inbox.ts
    participant J as work.ts
    B->>W: 1. id, kind, crm, text
    W->>W: 1. lock, check, record
    W->>M: 2. after the commit
    M->>A: 2. message.requested
    A->>S: signed
    S-->>M: 3. sent, queued, failed, refused or silence
    M-->>B: 6. the purchase as it is now
    S->>I: 4. message.changed
    I->>M: 4. sent or failed
    J->>M: 5. what has no end yet
    M->>A: 5. the same request
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a message has a third channel, `crm`, and a new state, `unsure`. `channel === "whatsapp"` meant "every WhatsApp" and now means the ordinary one, opened in another tab - it is branched on in `writing.ts`, `messages.ts`, `write-box.tsx`, `send-button.tsx` and `message-words.ts` |
| stored data | new nullable columns in `purchase_messages`; the check of `channel` gains `crm`. `won_sales` gains `link_sent_to`, the number that a `link_sent_at` was seen with, filled for the ones that exist with the number they have now |
| readers | the card, the box, the history; "Integração" lists `message.requested`, and its "Último pedido avisado" looks only at orders |
| shared code | `Store` gains `crm`, null by default - made in `store.ts`, `serve.testing.ts`, `store.testing.ts`, and filled in `main.ts`. `readIntegration` gains `messages` - callers: `main.ts`, tests. `sign` and `noteMessage` gain a caller. `isDone` of `outbox.ts` is shared with the retries. `forgetPerson` and `eraseTestOrders` cover the new columns, the second already by deleting rows. `BoardOrder` and `BoardSale` gain `whatsappBy`, `conversationUrl` and `crmTrouble`; `BoardSale` gains `crmSentAt`; `TeamMessage` gains `problem`, `said` and `freeAt`, when another one may follow |

```mermaid
erDiagram
    won_sales |o--o{ purchase_messages : "was written about"
    orders |o--o{ purchase_messages : "was written about"
    contacts |o..o{ won_sales : "is named by"
    contacts |o..o{ orders : "has the number of"
```

New: no entity. The relation of an order with a contact is by number, computed when it is read. One-way constraints: a request is there only for `crm` (door 1).

States of a message through the CRM, each worth more than the ones above it, which is how a late answer never undoes a newer one:

```mermaid
stateDiagram-v2
    state "asking" as asking
    state "silent: nobody answered" as silent
    state "queued" as queued
    state "unsure: superbaileys does not know" as unsure
    state "failed" as failed
    state "sent" as sent
    [*] --> asking : recorded, before it leaves
    asking --> silent : 5xx, or no answer
    asking --> queued : 200 queued
    asking --> sent : 200 sent
    asking --> failed : refused, or 200 failed
    silent --> queued : asked again
    silent --> sent : asked again, or message.changed
    silent --> failed : asked again, 422
    queued --> sent : message.changed, or asked again
    queued --> failed : message.changed, or asked again
    queued --> unsure : a day without an end, or error unknown
    unsure --> sent : message.changed
    unsure --> failed : message.changed
    failed --> sent : message.changed
```

The page sees `waiting` for asking and queued, and `unsure` for silent and unsure.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/admin/orders/:number/messages`, `/api/admin/sales/:id/messages` | `channel` also `crm`; `despite`, the id of the last message whose end is unknown, when the person looked | the purchase, also when the CRM refused: its newest message says so | 200, 400 `invalid`, 401, 403, 404, 409 `not_now`, `message_unsure`, `message_sent` | the team; 401, 403 |
| `POST /api/integration/events` | `message.changed`, as today | `applied: true` when it changed something | 200, 400, 401, 413, 429, 503, as today | superbaileys, signed; 401 for the rest |
| `POST` to `INTEGRATION_URL`, `message.requested` | the closed contract, section 6 | `status`, `error`, `conversationUrl` | 200, 400, 401, 422, 429, 503, as section 8 | the store, signed; 401 for the rest |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. How a message through the CRM is kept | `purchase_messages.crm_outcome text` in `asking`, `silent`, `queued`, `unsure`, `failed`, `sent`, only for `channel = 'crm'`; `problem text`, a code; `said text`, what superbaileys wrote for the team in a 422, up to 300 characters; `request jsonb`, exactly what was asked, null once it ended; `next_at timestamptz`, when to ask again, null when never. Not named `outcome`, which the running version reads unqualified from `outbox_emails` in the same query | the text built again for each try - the name, the price or the time to pay could be others, and the same `requestId` would carry two messages. A table of its own - the history and the card would join two |
| 2. How the store asks the CRM for something | `Store.crm: Crm \| null`, with `Crm.ask({ type, id, at, data })` answering `{ status, body }`, `status: 0` for silence. It never throws, never runs in a transaction, and reads the body. Phase 5 uses the same | `post` of `outbox.ts` - it throws the body away, which is all right for a notice and not for a request |
| 3. The switch | `INTEGRATION_MESSAGES=on`, in the API. It needs `INTEGRATION_URL` and `INTEGRATION_SEND_SECRET`; anything else than `on` is off | asking superbaileys what it knows - the contract has no such question. One switch for both phases - superbaileys delivers them apart |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a message leaves by the CRM (P1)

Someone reads the message, touches one button, and it is in the conversation.

**Acceptance Criteria**

1. WHERE `INTEGRATION_MESSAGES` is not `on`, or `INTEGRATION_URL` or `INTEGRATION_SEND_SECRET` is missing, the panel SHALL be as before this feature: WhatsApp opens in another tab, `whatsappBy` is `app`, no conversation is offered, and `channel: "crm"` SHALL be refused with 409 `not_now` with nothing recorded or sent; the log SHALL say why when the switch is on and cannot work
   - turned off with messages that had no end → each becomes `unsure` 16 minutes after its click and its request is emptied, and until then another one is refused as in 12; after that nothing is refused
2. WHERE it is on, the box SHALL show "Enviar para (48) 99999-0010", and its arrow "WhatsApp · (48) 99999-0010, pelo CRM", "Email · …, pela loja" and "Copiar o link", as in `.specs/features/orders-board/captures/sale.png`; no tab opens
   - a test purchase in the live store → as when it is off
3. WHEN someone sends it THEN superbaileys SHALL get one signed `message.requested` with the `requestId`, the time of the click, the contact, the text followed by the link in a new line, `purpose`, `saleId` with the id of superbaileys when there is a sale, `orderNumber` when there is an order, and the name and the id of who asked, the id up to 100 characters
   - link → `sale_link`; pay → `payment_reminder`; pickup → `pickup`; sent → `tracking`; undelivered → `undelivered`; expired and talk → `other`
4. WHEN the same message is asked twice, also at the same time, THEN one row SHALL be recorded and superbaileys SHALL be asked once by the page
5. The message SHALL go to the number on the button: `contact.id` is always `null`, and `whatsapp` that number, with 55
6. WHEN the answer is `sent` THEN the page SHALL say "Mensagem enviada." and close as today, and the history "Link enviado por WhatsApp · Bia, hoje, 10:32"; when it is `queued`, "A mensagem está saindo." and "Link saindo por WhatsApp"
7. IF the answer is `422`, `429`, `503`, another `4xx`, a redirect, `200` without a known `status`, or `failed` with another error than `unknown` THEN the message SHALL be recorded as failed and never be tried again; the box SHALL stay open with what was typed, say "A mensagem não saiu" and why, and offer "Enviar por email" when there is one, and "Usar o WhatsApp comum"
   - `422 test_number_only` with a `message` → that message; `503 whatsapp_disconnected` → "O WhatsApp da loja está desconectado no CRM."; `200 {}` → "O CRM ainda não envia mensagens pela loja."; `429` → says to wait
   - `failed` with `unknown`, now or in a retry → `unsure`, as in 14
8. WHEN the message is a `talk` THEN its button SHALL be off until the person wrote something, as by email

### S2: nobody knows if it left (P1)

The connection falls in the middle, and the customer does not get two.

9. IF the answer is another `5xx`, or none in 16 seconds, or a body that is cut THEN the message SHALL be `unsure`, and the store SHALL ask again with the same `requestId` and `timestamp`, and a new `webhook-timestamp`, 30 seconds, 1, 2, 4... minutes later, up to an hour, for a day
   - a restart in the middle of the request → the same, from the row
   - in a retry, `200` with a `status` and `422` decide; any other answer leaves it as it was
10. IF what the message says no longer holds, or its time to pay ended, or 10 minutes went by since the click, THEN it SHALL not be asked again before 16 minutes after the click, when superbaileys can only say how it ended; `422 expired` then SHALL mean that it did not leave. One that is known to be `queued` may be asked at any time
11. WHEN it is known how a message ended THEN its request SHALL be emptied; WHEN its person is erased THEN too, and it is not asked again
12. WHILE the last message of a purchase is `waiting` or `unsure`, by the CRM, another one by any channel SHALL be refused with 409 `message_unsure` until 16 minutes after its click, also with `despite`, and then unless `despite` is its id; not once what it was about is done, because the next message is about something else; IF it was sent meanwhile THEN 409 `message_sent`, and the page SHALL say that it left and show it
13. WHEN someone says that they looked, "Já conferi, enviar outra", THEN the box SHALL let another one be sent; before the 16 minutes it SHALL say from what time that is possible, and not offer it
14. WHEN `message.changed` comes THEN the message SHALL be `sent`, or `failed` with its error, and the answer `applied: true`; `false` when it already was, when it is `sent`, or for an unknown id or one that is not of the CRM; `failed` with `unknown` SHALL be `unsure`; `sent` after `failed` SHALL be `sent`; one that comes before the answer to the request SHALL win over `queued`

### S3: the card tells it, and leads to the conversation (P1)

15. WHERE it is on, WHEN the contact with the number of a purchase, or else the one of its sale, has an address at the host of `INTEGRATION_URL` THEN the number on the card SHALL open it in another tab, with the icon of `.specs/features/orders-board/captures/board.png`, and the dialog SHALL have "Ver conversa" beside "Escrever", or "Ver conversa no CRM" alone when the message is what it shows, as in `.specs/features/orders-board/captures/modal.png` and `.specs/features/orders-board/captures/sale.png`, and in the box of the number on a phone, as in `.specs/features/orders-board/captures/mobile.png`; otherwise neither is there
   - another host, `http:`, a contact that was erased or deleted, a test contact in the real store → nothing
16. WHILE the last message of a purchase is `unsure` its card SHALL say "Não sabemos se a mensagem saiu", with "Ver conversa" when there is an address; when it `failed`, "A última mensagem não saiu"; neither once what it was about is done, or another one was sent after. The box SHALL say the same, and what to do
17. WHEN the CRM says in `linkSentAt` that the link was sent, and it is on, THEN the card SHALL say "Link enviado…" with the later of both times, the box SHALL say it before another is sent, and the history SHALL have it once: not again for one that the store asked for
   - the number of the customer changed after it → it does not count
18. "Integração" SHALL list each request by its id, with how it went and never what it said, and, where it is on, say so; "Último pedido avisado" SHALL not count them

## Out of scope

| Excluded | Why |
| --- | --- |
| Turning it on | superbaileys' phase 2 is not live; the owner says when |
| Showing what a customer answers | the design: "chega só no CRM" |
| Correcting a contact, or its number | the CRM owns it |
| An email to the team when superbaileys answers 400, 401 or 404 | the person who clicked sees it at once, with the code |
| "Novo pedido", "Editar venda", "O cliente desistiu" | phase 5, with door 2 of this one |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| The ordinary WhatsApp while the CRM works | offered only after a message did not leave | the table of the design has only the CRM, email and the link; its text offers it when the CRM fails | y - user delegated: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes" |
| Another channel while nobody knows if a message left | also asks "Já conferi" | the harm is the customer getting it twice, by any way | y - user delegated, as above |
| Which conversation an order of a sale opens, when its customer typed another number | the one of the number on the card, and without it the one of the sale | the number is what is touched | y - user delegated, as above |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 what he asked: "Nos botões de enviar pelo WhatsApp, e nos cards do pedido, mostrar o número do whatsapp do cliente/contato, e enviar via SuperBaileys -> e ter um botão pra ver a conversa/chat externo lá no superbaileys. Além disso, deixar a opção de envio via e-mail, naquele icon estilo caret-down, ao lado do envio pelo whats. O whats não terá caso não tenha número do whats daí, tendo apenas email." - criteria 2, 3, 15
- Q2 build it in phases: "Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado" - all criteria
- Q3 what superbaileys has: "Até avisarmos, não contem com os pedidos novos: um 200 sem "sale", sem "applied: true" ou sem "status" continua significando "ainda não disponível"." - criteria 1, 7

## Differences from the source

| Source shows | Product shows | Confirmed |
| --- | --- | --- |
| "Novo pedido", "Editar venda", "O cliente desistiu…" | nothing | y - phase 5 of the approved design, AD-056 |
| The link inside the text of the message | below the text, in the same box | y - AD-058 |

## Sources

- https://claude.ai/artifact/GHjTFZtjaEi2BXBZHbNbEC, 2026-12-22 - binding - "Atendimento e CRM", "Como a mensagem sai"
- `prompt-final-superbaileys-pedidos-e-mensagens.md`, in the project's files, 2026-12-22 - binding - the closed contract, sections 4, 6, 7 and 8
- ![sale](../orders-board/captures/sale.png) - binding - the box, the arrow, "Ver conversa no CRM"
- ![modal](../orders-board/captures/modal.png) - binding - "Escrever" and "Ver conversa"
- ![board](../orders-board/captures/board.png) - binding - the number that opens the conversation
- ![mobile](../orders-board/captures/mobile.png) - binding - the same on a phone
- Renato, 2026-12-21 - the standing mandate - "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes."
