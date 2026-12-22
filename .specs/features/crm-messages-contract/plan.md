# The contract with superbaileys for messages and renewals

**Approved**: 2026-12-22 - user: "Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado." (Claude approved the 12 adjustments with three additions, and this is phase 1 of the "Pedidos" page. He has not read this plan. Standing mandate of 2026-12-21: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes.")
**Settled mid-build:** none
**Review:** sent at fe2bb20
**Fix pass:** done - three small findings, each with a test but the first: `docs/integration.md` says that an expired link needs another `renewedAt`; a day that does not exist is refused; an object in place of an id answers 400 and not 500. AD-056 of the review is AD-060 now, because another phase took that number
**Break the plan:** round 1 - critical: 0, high: 3, all changed the plan - (1) the first `renewedAt` could renew for a request that the rule of today had already answered: while none is stored, it has to be later than the prices (criterion 6); (2) an address of a conversation refused at the entrance, by a setting still missing or another host, was lost for good: it is kept as it came, and its host is checked by whoever shows it (AD-060); (3) the address stayed in the sales of a person who was erased: it is kept only with the contact (door 1)

## Problem

The store and superbaileys agreed on 2026-12-22 on what each tells the other so that the team can create sales and send WhatsApp messages from the panel. The store cannot take its part yet:

1. A message of a type it does not know, such as `message.changed`, answers 400, so superbaileys would try again for 3 days.
2. A newer version of a sale that changes nothing renews its price once the link expired. superbaileys is about to make a new version each time it notes that a link was sent, or corrects a contact, so the price of a customer would change with nobody asking for it.
3. `conversationUrl`, `requestId`, `renewedAt` and `linkSentAt` are thrown away. A version is taken once, so what is lost now does not come back when the screens that need it are built.

The source gives no number for the cost: both systems are in test.

When this ships, superbaileys can start to send all of it, and an expired price is renewed only when a person asked. There is no screen in this phase.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Change the price of a sale because a link was sent or a contact was corrected | `newTerms` compares `renewedAt` with the one that is stored | 3, 5 |
| Lose a renewal because its version was skipped | what is compared is the time of the request, carried by every later version, and never which fields changed | 2 |
| Renew twice for one request | the time is stored in the transaction that takes the version, and stored even when the link still held | 4, 5 |
| Change how sales work for a superbaileys that does not send `renewedAt` yet, or that starts to | absent is not the same as `null`, and keeps the rule of today; the first time that comes counts only if it is later than the prices | 6 |
| Lead the team to an address that is not of superbaileys | nothing shows the address in this phase; only `https` is stored, and AD-060 binds whoever shows it to check its host against `INTEGRATION_URL` | 9 |
| Keep the way to the conversation of someone who asked to be erased | it is only in `contacts`, where `forgetPerson` and `contact.deleted` empty it with the name, and an erased contact takes nothing more | 10 |
| Make anything leave the store because of what it received | `message.changed` only writes to the list of messages | 11 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| superbaileys sends the fields as the closed contract says, and only after it is told that the store takes them | vendor support | its answer, 2026-12-22, brought by Renato: "Contrato fechado [...] Vou precisar de dois avisos seus: quando a loja aceitar message.changed e quando ela já usar a regra de renewedAt. Até lá, construo tudo, mas não envio essas partes para ela." It still checks the three additions against its code; if one does not fit, each is one function here |

## Shape

This reuses the door that every message already goes through, `inbox.ts`, and the comparison of versions in `sales.ts`. The rules run in `apps/api/src/integration` and `apps/api/src/store`, covered by Vitest.

1. superbaileys -> `integration/routes.ts` (exists), or `integration/feed.ts` (exists) when it is read again - hands the body on
2. `integration/messages.ts` (exists) - reads the new fields and the new type, or names the wrong one
3. `integration/inbox.ts` (exists) - chooses by type; a `message.changed` is only listed
4. `integration/contacts.ts` (exists) - keeps `conversation_url` with the contact (door 1)
5. `store/sales.ts` (exists) - `newTerms` decides whether the terms are renewed; the marks are kept with the sale (door 1)
6. out: the same answers as today

```mermaid
flowchart LR
    S[superbaileys] -->|1| R[integration/routes.ts, feed.ts]
    R -->|2| M[integration/messages.ts]
    M -->|3| I[integration/inbox.ts]
    I -->|4| C[integration/contacts.ts]
    I -->|5| W[store/sales.ts]
    C --> D[(Postgres)]
    W --> D
    I -->|message.changed: listed only| D
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | "the same sale again" stops meaning "renew it" when `renewedAt` came - `newTerms` is the only one that branches on it |
| stored data | nothing to migrate: the new columns are empty for what exists. While `renewed_at` is empty, `agreed_at` stands for it |
| readers | none yet. "Ver conversa", the state of a message and "Editar venda" come in phases 4 and 5. The list of messages in "Integração" names the new type |
| shared code | `readMessage` - caller `inbox.ts`; `WonSale` and `ChangedContact` grow - made only in `messages.ts` |

```mermaid
erDiagram
    Contact |o--o{ WonSale : "is named by"
```

New: nothing but columns. One-way constraints: none.

States: none - the states of a sale do not change, and those of a message arrive with the table of what was asked, in phase 4.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /api/integration/events` | also `message.changed` with `requestId`, `status`, `error`; `contact.conversationUrl`; `requestId`, `renewedAt`, `linkSentAt` in `sale.won` | as today; `applied: false` for `message.changed` | as today: `200`, `400 invalid`, `401 not_signed`, `413`, `429`, `503 integration_off` | superbaileys, signed |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Where the new fields live | `contacts.conversation_url text NOT NULL DEFAULT ''`; `won_sales.request_id uuid`, `renewed_at timestamptz`, `link_sent_at timestamptz` | the message as it came, in one `jsonb` - it would keep what the store does not know, personal data included, and erasing would have to look inside it. The address of the conversation in the sale too - it would stay in what was bought after its person is erased, and superbaileys sends a `contact.changed` whenever it changes |
| 2. When a price is renewed | `renewedAt` other than the stored one, and the link expired. While none is stored, later than `agreed_at` | "only `linkSentAt` changed" - the store may skip the version that renewed, and would then lose it |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A link is renewed only when somebody asked (P1)

**Acceptance Criteria**

All of these are about a newer `sale.won` with no commercial change, of a sale that is not lost.

1. WHEN `renewedAt` is other than the stored one and the link expired THEN the prices and the 30 days SHALL be renewed, also when the contact is another one
2. WHEN the version that renewed never arrived, and a later one with the same `renewedAt` and a `linkSentAt` does, THEN it SHALL renew
3. IF `renewedAt` is the stored one, written in any time zone, or `null`, THEN nothing SHALL be renewed, even with an expired link: `itemsCents` stays and `problem` is `link_expired`
4. WHEN `renewedAt` is other than the stored one and the link holds THEN the time SHALL be stored, and the prices and the days SHALL stay
5. WHEN the link of criterion 1 or 4 expires later and the same `renewedAt` comes again THEN nothing SHALL be renewed
   - the same with a corrected name, and with a new `linkSentAt`
6. WHEN `renewedAt` is absent THEN the rule of today SHALL hold: an expired link of the same `contact.id` is renewed; the stored time SHALL stay
   - renewed that way, and later expired again, with `renewedAt` coming for the first time → a time before that renewal renews nothing, and one after it renews
7. WHEN a commercial field changes, or a lost sale is won again, THEN the prices and the days SHALL be renewed whatever `renewedAt` says; a received sale SHALL keep its prices, and a paid order SHALL stay as it is
   - an expired sale whose order waits for payment, with a new `renewedAt` → `pending`, and renewed when that order ends unpaid

### S2: What superbaileys says is kept for the next phases (P1)

**Acceptance Criteria**

8. WHEN `contact.changed` brings a `conversationUrl` in `https`, of any host, THEN it SHALL be stored with the contact as it came; a later `null` or absent one SHALL empty it. The one in a `sale.won` SHALL be ignored
9. IF `conversationUrl` is not `https`, not an address, or longer than 1000 characters THEN it SHALL be kept empty and the rest of the message SHALL be taken
   - `javascript:`, `http:`, a number → empty
10. WHEN a contact is deleted, or a person erases the account, THEN its `conversationUrl` SHALL be emptied, and a later message about an erased person SHALL not bring it back
11. WHEN `message.changed` comes with a UUID in `requestId` and a `status` of `sent` or `failed` THEN the answer SHALL be 200 `{ "applied": false }`, because the store asked for no message yet; it SHALL be listed by its `requestId`, and nothing else SHALL change; any text in `error` SHALL be accepted
12. IF `requestId` or `status` of `message.changed` is not one of those THEN 400 SHALL name `data.requestId` or `data.status`
13. WHEN `sale.won` brings `requestId` and `linkSentAt` THEN they SHALL be stored as they are in the last version taken, also after the payment and while a version waits; `null` or absent is stored as none
14. IF `requestId` is not a UUID, or `renewedAt` or `linkSentAt` is not a time in ISO 8601 with its zone, THEN 400 SHALL name the field and nothing SHALL be stored
15. The page `docs/integration.md` SHALL tell the new fields, the new type and the new rule, with examples that the tests send as written

## Out of scope

| Excluded | Why |
| --- | --- |
| Sending `message.requested`, `sale.requested` and `sale.loss_requested`, and the state of each message | phases 4 and 5. Until then every `requestId` of a message is unknown, and "`sent` is worth more than `failed`" has nothing to act on |
| Any screen, and the new fields in the answers of the panel | the owner's phases: this one has no screen |
| Checking the host of `conversationUrl` | phase 4, which shows it: AD-060. Addition C still waits for superbaileys, and a rule at the entrance would lose what it refused |
| The version of a sale in the panel | phase 5, which uses it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Whether another contact and a new `renewedAt` in the same version renew | yes | the table of the contract that the owner sent speaks only of commercial changes | y |
| A wrong `renewedAt`, `linkSentAt` or `requestId` | 400 that names it | user delegated; as every other field of a sale, and a renewal ignored in silence would be found by a customer | y |
| `null` or absent after a time was stored | the stored `renewed_at` stays | user delegated; otherwise the same old time would look new when it comes again | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 build it, if Claude approves: "Espere a análise final e me dê o veredito. Se você aprovar tudo, comece a construir com a TLC Spec Lean em fases, bem planejado. E se aprovar tudo, me dê o prompt para jgoar no SuperBaileys para ele fazer a parte dele." - all criteria
- Q2 what superbaileys waits for: "Vou precisar de dois avisos seus: quando a loja aceitar message.changed e quando ela já usar a regra de renewedAt." - criteria 1 to 7, 11
- Q3 what must never happen, and the choices of how: "Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." - Must never, Assumptions

## Differences from the source

None - no capture came with the request

## Sources

- The closed contract, `prompt-final-superbaileys-pedidos-e-mensagens.md` in the project's files, 2026-12-22 - binding - additions A and C, sections 5 to 7
- `docs/integration.md` - binding - what stays as it is
