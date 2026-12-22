verified_sha: efc4a9fb1165ce8c085ff2a194fadb1e3acd21fc
fix_pass_sha: f60dbddeb2fc2173a7fb81402c108b9c43f14a05

# Review of orders-fluidity

**Verdict: fix before calling it done.** The request, both quoted answers and most criteria are met: the drag, taking a preparation back, "Já conferi", the message box, WhatsApp or email with the arrow, only email without a WhatsApp, "Não enviei" and the history all work in the browser or in the API. No money or stock is lost. Five behaviors contradict the plan, each confirmed by a probe: two in the drag, one in "Desfazer" and two in emails that should not leave. Six rows of the captures differ without an approval.

How it was checked: the code of every commit after 15b0abe; five API probes on `createTestStore` (`/tmp/review/probes/api.test.ts`); a browser on a throwaway copy of the demo at port 4379, with its own seeded in-memory database (`/tmp/review/demo/ui.ts`, `shots.ts`, `m.ts`). A slow answer was made by delaying `POST …/preparing` in the browser, and `wa.me` was stubbed. The running app at 4279 was not touched. The full suites were not run.

## Findings

### Behavior

1. **Esc during a drag, then letting go over the same card, opens the card** (criteria 6 and 8: with Esc nothing changes, and letting go after a drag does not open the card). `finish()` in `use-drag.ts` removes `pointerup` on Esc, so nothing swallows the click that follows.
   - Probe: press on "Davi Rocha", move 19 px, Esc, release. Returned: the address became `/admin/pedidos/1051`. The same without Esc stayed on `/admin/pedidos`.
2. **A second card let go while the first is still being saved is silently lost, and the first jumps back meanwhile** (criterion 6: the card is there at once, and goes back if the API refuses). In `board.tsx`, `moved` holds one card, and `act` in `use-acts.ts` returns without a word while `busy`. `busy` also covers reading the board again.
   - Probe: `preparing` delayed 2.5 s; drop 1051 on "Em preparo", then 1050. Returned: after the second drop both cards were in "A preparar"; at the end 1051 was in "Em preparo", 1050 still in "A preparar", with one request in all and no message about 1050.
3. **"Desfazer" of the invoice is accepted after somebody went on with the order** (criterion 3: it is refused and the page says why). `markInvoice` only asks for `paid_at`.
   - Probe: preparing, `invoice {issued: true}`, `sent`, then `invoice {issued: false}`, which is what the undo sends. Returned: 200, stage `sent`, `invoiceIssued: false`.
4. **The email with the link of a sale leaves after its customer completed the sale** (criterion 16: "the sale of a link was completed or lost … it shall never leave"). `isDone` in `outbox.ts` looks at `won_sales.order_id`, which is only written when the order is paid; a completed sale that waits for payment is only seen by `orders.sale_id`.
   - Probe: `link` by email queued, the customer completes the sale (order 1001, awaiting payment), then `sendEmails`. Returned: outcome `sent`, with "Abrir a compra".
5. **An email about an order leaves after the order was canceled** (criterion 16: "the order was paid or canceled meanwhile"). `isDone` looks at the order only for `pay`.
   - Probe: pickup order in preparation, `pickup` by email queued, order canceled by the team (200, status `canceled`), then `sendEmails`. Returned: "Seu pedido está pronto" was sent. If the plan meant only reminders, its sentence has to say so; telling a customer that a canceled order is ready is wrong either way.

### Captures: each `differs` row that the spec does not approve

6. drag: the column under the pointer has a solid border; the capture has it dashed.
7. drag: the places end with a border at the bottom of the window; in the capture they go on past it.
8. drag: the card in the air is about 212 px wide; in the capture, about 228.
9. sale: a pencil was added in the message, and takes width from the text, which breaks after "Confira,".
10. sale: the lines between the ways go from edge to edge of the menu; in the capture they are inset. Its rows are tighter ("Copiar o link" 40 px, not 54; the menu 157 px, not 180), and its shadow is smaller.
11. sale: on the right side, titles are 29 px from their first line, not 35, and "O link vale até" is 30 px below the total, not 35. This spacing is from before this work.

## Capture: drag.png (1280 × 720, at 2×)

Differences of up to 3 px are `same`.

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Side menu, its icons, the red "6", the current one | same | |
| "Pedidos" | same | |
| Search, "Quadro", "Lista" | same | further right, because "Novo pedido" is absent |
| "Novo pedido" | differs, approved | absent (phase 5) |
| Filters, "Com problema 1" in red | same | 2 px lower |
| Six columns, their width, gap and top | same | 188 px, 10 px; 2 px lower |
| Names, hints and counts; "Cancelamento" without a count, "Pedir ou decidir" | same | |
| "Aguardando cliente": grey, dashed, barred circle, "Não volta", "Este pedido já foi pago." | same | |
| "Em preparo": green, check, "Solte aqui", "Começa o preparo na hora." | same | |
| Border of "Em preparo" | differs | solid while the pointer is over it, not dashed |
| "Enviado": orange, dashed, icon, "Abre o envio", "Etiqueta ou código de rastreio." | same | |
| "Concluído": grey, dashed, "Ainda não", "Só depois de enviado." | same | |
| "Cancelamento": orange, dashed, "Abre o cancelamento", "Nada é cancelado ao soltar." | same | |
| Bottom of the places | differs | a border closes them at the end of the window |
| Place of the card, faded | same | |
| Card of Elisa Prado: texts, icons, buttons | same | |
| Arrow beside the numbers | differs, approved | absent (phase 4) |
| Dates "24/12" | same | "25/12", from the seed |
| Card in the air: tilt, shadow, texts, buttons | same | about 3° |
| Width of the card in the air | differs | about 212 px, not 228 |
| Square white corners of the card in the air | same | clean; in the capture they are a flaw of the picture |
| What fits | same | both cards of "A preparar" and every place |

## Capture: sale.png (1280 × 850, at 2×)

| What it draws | Mark | Running screen |
| --- | --- | --- |
| Dialog: width, corners, shade, "Ana Souza", "Venda do CRM", "×" | same | |
| Height and top of the dialog | differs, approved | 580 px, not 736: the box does not grow with the menu (AD-057) |
| Five steps, the first in orange | same | |
| "Agora: o cliente completa e paga" | same | |
| Message: green box, its words | same | |
| Link of the message | differs, approved | in its own line, grey (AD-058); the host is the one of the copy |
| Pencil in the message | differs | added; the text breaks earlier |
| "Enviar para (48) 99999-0010", icon, height, arrow | same | |
| Menu: as wide as the button, icons, "WhatsApp", check mark, "Email", "ana@exemplo.com, pela loja", "Copiar o link" | same | |
| "pelo CRM" | differs, approved | absent (phase 4) |
| Lines between the ways | differs | from edge to edge, not inset |
| Height of the rows and shadow of the menu | differs | 157 px in all, not 180; smaller shadow |
| Menu inside the box | differs, approved | over the next box (AD-057) |
| "O dinheiro já entrou por fora?", its text, "Já recebi R$ 135" | same | seen with the menu closed |
| "Cliente", telephone, email | same | |
| "Ver conversa no CRM" | differs, approved | absent (phase 4) |
| "Velas e valores": lines, values, bold total | same | |
| "O link vale até 21/01." | same | |
| Spacing under the titles of the right side, and above "O link vale" | differs | 29 px, not 35; 30 px, not 35 |
| "Link enviado por WhatsApp · Bia, hoje, 10:32" | same | "Link enviado por WhatsApp · Bia, hoje, 18:09", after sending |
| "Venda ganha no CRM · hoje, 10:20" | same | other time |
| "Preencher pelo cliente" | same | |
| "Editar venda", "O cliente desistiu…" | differs, approved | absent (phase 5) |
| Board behind: card with "Link enviado" and the paper plane | same | after sending |
| Board behind: order of "Concluído" | differs, approved | 1034 before 1036: oldest first (AD-056) |
| What fits | same | the whole dialog, without scrolling |

After a sending the box has one more line, "Já enviada hoje, 18:09, por WhatsApp.", which criterion 19 asks for.

## Notes

- `startPreparing` answers 200 to an order that a colleague already started, and the page then offers "Desfazer", which would take back the colleague's preparation. Not probed.
- A reminder still leaves while a card is in review: `isDone` looks at the status, not at an open card payment, and `payLink` is already null then. Not probed.
- `sendEmails` looks at `isDone` once for up to 20 emails and then sends them one by one, so a payment during a slow batch is not seen. Not probed.
- When the first email about a sale fails and its customer pays anyway, the order keeps "O último email não saiu" until another message; the plan's words allow it.
- The columns get narrower when "Cancelamento" appears at the start of a drag (228 to 188 px), so what was under the pointer moves.
- A text changed after an answer that was lost gets another id, so the same person can receive two emails.
- The message about a failed delivery says "entregar o seu pedido 1041"; criterion 10 quotes "entregar o pedido 1041".
- "Já conferi" was probed through B, checked, B again, C, B, paid terms, B, lost: each asked again or stayed quiet as criterion 21 says, and an old version got 409.
- Taking back a preparation with a label being bought got 409 `has_label`.
- At 1024 px the board scrolled to its end with a card at the edge; at 390 px the box of a message fits, with its button at the bottom.
- The plan itself says that the owner did not read it; it rests on the approval of the design and on the standing mandate.
