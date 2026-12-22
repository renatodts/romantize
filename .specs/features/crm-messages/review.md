verified_sha: 3c6971b1b71a8713eea2dac50e8ccea2714a4b06
fix_pass_sha: 7c5b2d5eb163e93bbf25edb8848dd039b0dc05ba

# Review of crm-messages

**Verdict: fix before calling it done.** The request and the quoted answers are met: the number is on the button and on the card, the message leaves by the CRM with one touch, the number and "Ver conversa" lead to the conversation, email is in the arrow, and who has no WhatsApp has only email. I found no way to send the same message twice. Seven behaviors contradict the plan, each confirmed by a probe. The first blocks the team in an ordinary failure, and the second tells a customer something that is no longer true. The screens match what this feature adds to the captures, but for one spacing.

How it was checked: the code of every commit after 05fd20a; probes on `createTestStore` with the simulated CRM (`/tmp/crm-review/p.test.ts`, output in `out.txt`); a browser on a fresh in-memory database at 5181 and 5182 (`/tmp/crm-review/ui.spec.ts`, pictures in `shots/`). Conversations were given with `/testing/crm/conversations`, and time with `/testing/crm/later`. `wa.me` was stubbed. For finding 3 the API's answer was stubbed in the browser, with the values the API probe returned. The full suites were not run, and nothing was tried against the real superbaileys.

## Findings

### Behavior

1. **After "Já conferi", if the new message does not leave, every other way is refused, with a false reason** (criteria 7 and 12). `looked` in `write-box.tsx` keeps the id of the older message and sends it as `despite` for good. `checkLast` in `writing.ts` answers `message_sent` whenever `despite` is not the last message, even when the last one failed.
   - Probe, in the browser: a reminder with answer 500; 17 minutes later "Já conferi, enviar outra"; answer `503 whatsapp_disconnected`; then "Usar o WhatsApp comum", and then "Enviar por email". Returned: 409 `message_sent` for both, and "Uma mensagem já saiu enquanto você conferia, então esta não foi enviada", while the history says "Lembrete por WhatsApp não saiu". The API alone gave the same for `whatsapp`, `email` and `crm`. By the code, it lasts until the dialog is opened again, and the same id also blocks a deliberate new message after a true `message_sent`.
2. **"Seu pedido está pronto" leaves by a retry after the preparation was taken back** (criterion 10, and the `Must never` row about retries that no longer hold). `mayAsk` uses `isDone`, which for `pickup` only looks at paid and delivered.
   - Probe: a pickup order in preparation, `pickup` with silence, `preparing {started: false}` (200, stage `paid`), 31 seconds later the round. Returned: superbaileys was asked a second time, `purpose: "pickup"`, and the message became `sent`.
3. **Once the switch is off, an older message still marks the card and blocks the box** (criterion 1: the panel is as before, and after 16 minutes nothing is refused). `crmTrouble` and `freeAt` do not look at `Store.crm`. The API would accept another message; the page does not let it be sent.
   - Probe: `talk` with silence, `crm = null`, 17 minutes, the round, and the order read. Returned: `whatsappBy: "app"`, `crmTrouble: "unsure"`, `freeAt` filled. In the browser, with these values: "Não sabemos se a mensagem saiu", "Enviar para" disabled until "Já conferi, enviar outra", and "Veja no CRM" with no conversation offered.
4. **A test purchase in the live store leads to a real contact's conversation** (criterion 2: as when it is off). `talkOf` gives the address without looking at `card.test`.
   - Probe: a test order, the store with `test: false`, a real contact with the same number. Returned: `whatsappBy: "app"`, and `conversationUrl` with the address of that contact.
5. **The card says that the link did not leave, or that nobody knows, after the CRM said that it sent it** (criterion 16: neither once another one was sent after; criterion 17). `crmTrouble` ignores `link_sent_at`.
   - Probe: `link` ending `whatsapp_disconnected`, and in another run `failed` with `unknown`; then a `sale.won` with a `linkSentAt` after the click, to the same number. Returned: `linkSentAt` with the new time, together with `crmTrouble: "failed"` in the first and `"unsure"` in the second, where another message is also held.
6. **"Ver conversa" disappears when the contact with the number has an address of another host, although the contact of the sale has a good one** (criterion 15: "or else the one of its sale"). `conversationOf` chooses before `talkOf` checks the host.
   - Probe: `ct_2` with the number and `https://outro.example.com/c/2`; `ct_1`, of the sale, without a number and with an address at the CRM. Returned: `conversationUrl: null`.
7. **"Integração" lists as delivered a message that did not leave** (criterion 18: with how it went). `ask.ts` records every 200 as `sent`, which the page calls "Entregue".
   - Probe: answers `200 {}` and `200 {"status": "failed", "error": "send_error"}`. Returned: both rows with `result: "sent"` and an empty `problem`. The messages themselves are recorded as failed.

### Captures: each `differs` row that the spec does not approve

8. modal: "Escrever" and "Ver conversa" are about 22 px below the address; in the capture, about 31. "Escrever" was already there before this work.

## Capture: board.png (1280 × 850, at 2×)

Differences of up to 3 px are `same`. Only what this feature adds, and what it touches, is listed: the rest was reviewed in earlier phases. "teste", names, values and dates come from the seed.

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Telephone icon before the number, grey, 14 px | same | |
| Number, its size and colour, not underlined | same | underlined under the pointer |
| Icon of another tab after the number, grey, 14 px, about 6 px from it | same | |
| The icon on every card with a number, in every column | same | |
| Card with only an email: envelope, address, no such icon | same | |
| Height of the row of the number, and distance to the name and the candles | same | the target is bigger than the text, and moves nothing |
| Height of a card | same | 183.5 px; about 181 in the capture |
| "Link enviado hoje, 10:32", with its icon | same | with the time of the seed |
| "Enviar link" and "Lembrar" with the arrow; "Enviar por email" without it | same | |
| Round button of the message and "…" on the other cards | same | |
| What fits in the window: five columns, three cards in the first | same | |
| "Novo pedido" | differs, approved | absent (phase 5) |

## Capture: sale.png (1280 × 850, at 2×)

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Title, "Venda do CRM", close, the five steps | same | |
| "Agora: o cliente completa e paga" | same | |
| Green box with the message | same | |
| Link inside the text | differs, approved | in a line of its own, below (AD-058) |
| "Já enviada hoje, 18:59, por WhatsApp." | differs, approved | one more line, because it was sent; criterion 17 asks for it |
| "Enviar para (48) 99999-0010", with its icon, 42 px | same | |
| Arrow, and the line before it | same | |
| Menu: width of the button, border, corners | same | |
| Menu: height | same | 182.6 px; about 180 in the capture |
| "WhatsApp", "(48) 99999-0010, pelo CRM", icon, check | same | |
| "Email", "ana@exemplo.com, pela loja", icon | same | |
| "Copiar o link", icon | same | |
| Lines between the ways, inset | same | |
| "O dinheiro já entrou por fora?" and its button | same | partly behind the menu, because the menu is lower |
| Side: number and email, dark | same | |
| "Ver conversa no CRM": alone, whole width, icon, centered, white, border | same | |
| Its height | same | 36 px; about 33.5 in the capture |
| Its distance to the email and to "Velas e valores" | same | |
| Values, total, "O link vale até 21/01." | same | |
| "Link enviado por WhatsApp · Bia, hoje, 10:32"; "Venda ganha no CRM · hoje, 10:20" | same | with the times of the seed |
| "Preencher pelo cliente" | same | |
| "Editar venda", "O cliente desistiu…" | differs, approved | absent (phase 5) |

## Capture: modal.png (1280 × 850, at 2×)

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Title, number, steps, the box of the shipment, "Velas e valores", the foot | same | earlier phases; the order is of the site, so "do CRM" is absent |
| Number, email, address with its copy button | same | the CPF is one more line, from an earlier phase |
| "Escrever", with its icon, on the left half | same | |
| "Ver conversa", with the icon of another tab, on the right half | same | |
| Both of the same width, about 8 px between them, border, white, centered | same | 198.7 px each |
| Their height | same | 36 px; about 33.3 in the capture |
| Distance from the address to them | differs | about 22 px, not 31 |
| Distance from them to "Histórico" | same | |
| History: text, name and time | same | |
| "Novo pedido", behind | differs, approved | absent (phase 5) |

## Capture: mobile.png (390 × 800, at 2×)

The menu that rises from the bottom, in the middle, has nothing of this feature, and was not opened.

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Card: telephone icon, number, icon of another tab, grey | same | |
| Card: distances of the row, and height | same | 216 px; about 213 in the capture |
| Card: main button, message and "…" | same | |
| Dialog: number on the left of its box | same | |
| Dialog: "Ver conversa" and its icon, dark, on the right of the same row | same | 44 px for the finger |
| Dialog: what is in that box | same | email and CPF below the number, from an earlier phase |
| Dialog: address in a box of its own, with its copy button | same | |
| Dialog: foot with message, main button and "…" | same | |
| Dialog: no "Escrever" or "Ver conversa" as buttons | same | |
| "+" at the top | differs, approved | absent (phase 5) |

## Notes

- Not probed: `isDone` also misses, in a retry within the 10 minutes, a tracking code that was corrected, a customer who asked to cancel, and a sale whose link expired.
- Not probed: a message about a sale does not look at the last one of its order, and each locks its own row, so two people could write by both at once. The page leads from the sale to its order.
- Not probed: a `200` whose body is cut but ends cleanly, without a length to compare, is read as `not_ready`, so as "did not leave", and the ordinary WhatsApp is offered. Criterion 9 wants it `unsure`.
- Not probed: an answer that arrives after its person was erased writes `said` again.
- `503 store_changed` and `503 store_unavailable`, which are in the contract, are shown as "O CRM não disse por quê."
- `isOwnLink` hides from the history a link that the CRM sent by itself within 16 minutes of one of the store.
- A number with the ninth digit in one system and without it in the other finds no conversation by number; criterion 15 only asks for the same number.
- On an `unsure` card the conversation opens by the number and its icon; the words "Ver conversa" of criterion 16 are only in the dialog.
- A `talk` that failed or is unknown marks its card until another message is sent, also in "Concluído", because nothing makes a `talk` done.
- `/privacidade` already says that the CRM sends the messages, while the switch is off. The panel is not affected.
- The clock of the browser decides when "Já conferi" appears; the API still refuses before the time.
