verified_sha: 2d1e96f836fcbde42ba7dfaaeb4b387b0eaf3ee1
fix_pass_sha: c818db354fc522fae0277fe9711921e9b5fb8aab

# Review: one board for orders and sales

**Verdict: not ready to close. One fix pass is needed.** The board, the columns, the moves, the refusals after a request to cancel and the phone work as the plan says in what was read and used. No probe found money charged, returned or lost by mistake. Eight behaviors are wrong. One breaks a `## Must never` row (finding 1), one breaks a quoted reply (finding 7), and one makes the panel state an amount that is not recorded (finding 6).

How it was checked: the diff was read against the request, the replies and the criteria. A throwaway copy of the app (ports 4379/4380, own in-memory database, seeded with and without cancellations) was used at 1280x850 and 390x800. API probes ran on `createTestStore`, from `/tmp/rev`. Nothing in the shared app at 4279 was changed. The full suites were not run.

## Findings

### Behavior

1. **The link to pay is given when the order can no longer be paid** (Must never, row 6; criteria 6, 9, 18). `readOrderCards` gives `payLink` to any `awaiting_payment` order without a card in review. Payment itself also refuses when `expires_at` has passed (`payments.ts`, `cards.ts`) and when the sale was lost or received elsewhere (`refuseOver`).
   - Probe a: order with `expires_at` one second ago, not tended yet. The board returned a `payLink` and the main button "Lembrar", while its line said "O tempo para pagar acabou". `POST /orders/1001/payment` answered 409 `not_awaiting`. The message would say "está reservado até as" an hour that has passed. This normally lasts until the next round of the tending job, and up to a day if the gateway is silent.
   - Probe b: order of a sale whose next version is `lost` (`won_sales.next` set by SQL, which is the state left when ending the payment fails). `payLink` was still given, with "Lembrar", and paying answered 409 `not_awaiting`.
2. **After a step, a card beyond the first page of the list stays as it was** (criteria 10, 16). `joined` in `use-purchases.ts` keeps the old copy of every card that is not in the newest first page.
   - Probe: list with 35 newer orders, "Ver mais", then "Preparar" on order 1051. The toast said "Pedido em preparo." and the database had `preparing_at`. The row still said "A preparar" with the button "Preparar", also 21 seconds later. The same code keeps a card that left the filter.
3. **"Não poste com ela" disappears when the order has another problem** (criterion 9: label being canceled, "the line says not to post it"). `orderLine` tests `sale.changed` first, and `preparingLine` tests `stockShort` before `canceling`.
   - Probe: order in preparation with a label being canceled. Alone: "Etiqueta em cancelamento. Não poste com ela". With the sale changed: "A venda mudou no CRM". With candles missing: "Faltaram velas no estoque". There is no main button in any of them, so nothing on the card warns about the label.
4. **A label that was begun cannot be canceled, and its refusal is not shown, while the price does not come** (criterion 12). "Cancelar a etiqueta" and the carrier's problem are inside `Buy`, which exists only with an offer. The old page showed both without asking the price.
   - Probe: order 1046 with a `buying` shipment and the problem "Saldo insuficiente"; `GET .../1046/label` stubbed in the browser with 503. The dialog had only the invoice switch, the two choices and the error. It had no "Cancelar a etiqueta" and no "Saldo insuficiente".
5. **On a computer, the dialog of an order already sent has no invoice mark** (criterion 12). The switch is only in the panels `prepare`, `send`, `collect` and `done`. The old page had it for every paid order.
   - Probe: 1041 (not delivered), 1040 and 1039 (sent) at 1280x850 have no switch in the dialog; 1036 (delivered) has it. By the code, the same is true of an order being canceled. It remains in "…" on the card, and in "…" of the dialog on a phone.
6. **"Já recebi" on an unpaid order of the CRM states an amount that is not what is recorded** (criterion 19). The button uses the total of the order, with the shipping the customer chose. What is marked is the sale, which has no agreed shipping.
   - Probe: sale of R$ 65 with `shippingCents: null`, completed with R$ 18,90 of shipping. The button takes 8390 ("Já recebi R$ 83,90"). After `POST /sales/:id/received` the sale had `itemsCents` 6500 and `shippingCents` null. When it was then lost, the card said "Falta devolver R$ 65", although the person confirmed R$ 83,90. The old page named no amount.
7. **The WhatsApp button of an order to pay does not show the number** (reply Q2: "Nos botões de enviar pelo WhatsApp, e nos cards do pedido, mostrar o número do whatsapp"). The sale says "Enviar para (48) 99999-0010".
   - Probe: 1052 in the dialog says "Lembrar pelo WhatsApp", and on the phone it is cut to "Lembrar pelo WhatsA…". By the code, the large button of an expired order says only "Escrever".
8. **The dialog of a sale with a problem has no way to say that the money came** (criteria 13, 19). The old page offered it on every open sale.
   - Probe: sale with an expired link, at 1280x850. The dialog has only "Escrever para o cliente", "Escrever" and "Preencher pelo cliente", with no "Já recebi" and no "Mover para…". Only "…" on the card leads there.

### Captures: each `differs` row that the spec does not approve

- board: cards are 187 px high, not 181; the pitch of the lines is 25 px, not 24; the third card ends about 18 px lower; everything still fits.
- modal, sale, mobile: the bar of the current step is `#a8573c`, orange. The captures draw a brown (`#8d6e62` in modal.png, `#85685c` in sale.png) or a dark brownish red (mobile.png).
- modal: "Cancelamento…" is bright red (`#b3261e`), not the dark brownish red of the capture. The same in the phone menu.
- modal, sale: the shade behind the dialog is black, not brown (page under it `#7d7c7b`, not `#958d88`).
- modal: the chosen radio is a dark dot in a ring, not a filled circle with a white dot. The same in cancel and mobile.
- modal: the dialog is 742 px high, not 724. "×" is 9 px further left. The postcode has "CEP" before it.
- sale: the menu of the arrow is 288 px wide at the right, not as wide as the button; WhatsApp has no check mark; the email does not say how it goes.
- cancel: in the board with six columns at 1280 px, "Já devolvi" and "Pacote voltou" take a row of their own, with the other buttons under them, and the red lines break in two or three. The capture has one row and one line, in a column about 300 px wide.
- cancel: the choice of who pays has a border; the capture draws plain text with an arrow. The choices and the button are inside a white box; the capture has them on the dialog itself.
- mobile: the header is 60 px high, not 70. The tabs slide so that the current one is centered, which cuts "Cliente 3"; the capture shows it whole.
- mobile, order: the choice says "R$ 44,70 hoje. O cliente pagou R$ 43,20." in two lines, and "Informe a transportadora e o código."; the capture has short texts. The button says "Comprar etiqueta por", not "Comprar etiqueta,".
- mobile, order: phone and address are one box, "Cliente", with email and CPF, not two boxes of one line each.

## Inventory

Sizes in CSS px. "Approved" means that the plan's "Differences from the source" or a criterion covers it. Names, prices and dates that come from the invented data are not compared.

### board.png (1280x850, board without cancellations)

| What it draws | Result | Running screen |
| --- | --- | --- |
| Narrow menu, logo, 8 icons, active one in a beige square | same | |
| Red badge with 6 | same | |
| Title "Pedidos", size and place | same | |
| Search box, 250 wide, icon and text | same | further right, because there is no "Novo pedido" |
| "Quadro" / "Lista", colors and icons | same | |
| "Novo pedido" | differs, approved | absent (phase 5) |
| Five filters, "Com problema 1" in red with icon | same | 2 px lower |
| Five columns, 228 wide, 10 apart, beige, to the bottom | same | 2 px lower |
| Title, count and hint of each column | same | |
| Card: white, border, radius, 212 wide, 8 apart | same | |
| Card height and pitch of lines | differs | 187 and 25, not 181 and 24 |
| Name, and number or "Venda" at the right | same | |
| Phone or email with icon | same | |
| Arrow beside the number | differs, approved | absent (phase 4) |
| Candles; total and origin | same | "teste" is added to a test order |
| "Link enviado hoje, 10:32" | differs, approved | "Falta completar" (phase 3) |
| Other lines and icons (pay, deadline, pickup, label, invoice, tracking, delivered) | same | |
| "Enviar link" and "Lembrar" with arrow | same | |
| "Enviar por email", without arrow | same | |
| "Preparar", "Imprimir", "Enviar", "Já retirou", "Resolver", "Já chegou" | same | |
| No main button on a followed parcel and on delivered ones | same | |
| Conversation and "…" buttons, 34 px, at the right | same | |
| Red edge and red line of "Entrega não realizada" | same | |
| Order of the cards | differs, approved | problems, then oldest first |
| What fits in the window | same | every card whole; the third row ends about 18 px lower |

### modal.png (1280x850, order 1046)

| What it draws | Result | Running screen |
| --- | --- | --- |
| Width 1020, radius, centered | same | |
| Height | differs | 742, not 724 |
| Shade behind | differs | black, not brown |
| Name, "Pedido 1046", "do CRM" | same | "teste" is added by the data |
| "×" | differs | 9 px further left |
| Five steps, done ones dark, next ones beige, current in bold | same | |
| Color of the current step | differs | `#a8573c` |
| "Agora: preparar o envio até …" | same | |
| Invoice row with text and switch | same | |
| Two choices, border of the chosen one, texts | same | |
| Mark of the chosen radio | differs | dot in a ring |
| "Comprar etiqueta por R$ …", whole width | same | |
| "Velas e valores", three lines, bold total | same | |
| Beige right side | same | |
| Phone, email, address, copy button | differs | "CEP" before the postcode |
| CPF | differs, approved | added: the page of the order had it (12) |
| "Escrever" | same | whole width, because "Ver conversa" is absent |
| "Ver conversa" | differs, approved | absent (phase 4) |
| History, who and when | same | the order of its lines comes from the invented dates |
| White footer, "Mover para…" | same | |
| "Cancelamento…" | differs | bright red |

### sale.png (1280x850, sale of Ana Souza, menu open)

| What it draws | Result | Running screen |
| --- | --- | --- |
| Name, "Venda do CRM", steps, "×" | same | |
| Color of the current step; shade | differs | as in modal |
| "Agora: o cliente completa e paga" | same | |
| Green box with the message, link cut | same | |
| "Enviar para (48) 99999-0010" with icon and arrow | same | |
| Menu as wide as the button | differs | 288 px, at the right |
| WhatsApp with number, Email with address, "Copiar o link", icons and lines | same | |
| Check mark on WhatsApp | differs | absent |
| "pelo CRM" | differs, approved | absent (phase 4) |
| "pela loja" | differs | absent; the plan's assumption about email explains it, but its table of differences does not list it |
| Menu over the box, box grows | differs | the menu covers the next box, which does not move |
| "O dinheiro já entrou por fora?", text, "Já recebi R$ 135" | same | |
| Customer: phone and email | same | |
| "Ver conversa no CRM" | differs, approved | absent (phase 4) |
| Values, discount, shipping, total, "O link vale até" | same | |
| History | differs, approved | without "Link enviado" (phase 3) |
| "Preencher pelo cliente" | same | |
| "Editar venda", "O cliente desistiu…" | differs, approved | absent (phase 5) |

### cancel.png (column in the board of 1280 px, and order 1043)

| What it draws | Result | Running screen |
| --- | --- | --- |
| "Cancelamento", count, "Decidir e devolver" | same | |
| Three cards with red edge, name, number, phone, candles, total | same | |
| Arrow beside the number | differs, approved | phase 4 |
| Red lines, words and icon | same | |
| Red lines in one line | differs | two or three lines |
| "Decidir" beside the other buttons | same | |
| "Já devolvi", "Pacote voltou" beside the other buttons | differs | in a row of their own |
| Name, number, "×" of the dialog | same | |
| Notice with red edge, title and text | same | |
| "Cancelar e devolver" chosen, text | same | radio as in modal |
| "Frete da entrega, R$ 43,20", "A loja paga" | differs | the choice has a border |
| "Volta para o cliente", bold amount | same | a text about stock and email is added under it |
| "O cliente vai ficar com o pedido" | same | adds that the customer gets an email |
| Red button with the amount, whole width | same | |
| Choices without a box around them | differs | inside a white box |
| Only this content | differs, approved | with "O pacote já saiu" (31), values, customer and history (12) |

### mobile.png (390x800)

| What it draws | Result | Running screen |
| --- | --- | --- |
| Menu, "Pedidos", search, filter | same | |
| Height of the header | differs | 60, not 70 |
| "+" | differs, approved | absent (phase 5) |
| Tabs with counts, current one bold and underlined | same | |
| Place of the tabs | differs | current one centered, "Cliente 3" cut |
| Color of the underline | differs | orange, as the current step |
| Cards, contents, 44 px buttons in one row | same | 217 high, not 213 |
| Arrow beside the number | differs, approved | phase 4 |
| What fits | same | two cards and most of the third |
| Order of the cards | differs, approved | oldest first |
| Menu from the bottom, handle, "Gabi Torres · 1046", icons, lines, height | same | |
| "Mover para Enviado", "Concluído" off, invoice, address, "Cancelamento" | same | |
| "Voltar para A preparar" | differs, approved | off, "O preparo já começou." (phase 3) |
| Color of "Cancelamento" | differs | bright red |
| Order: arrow back, name, number, short steps | same | |
| Title, invoice without its text, two choices | same | |
| Texts of the choices | differs | longer |
| Line with candles and total | same | opens to the rest |
| Phone and address in two boxes | differs | one box, with title, email and CPF |
| "Ver conversa" | differs, approved | phase 4 |
| Footer: conversation, main button, "…" | same | |
| Text of the main button | differs | "por" in place of the comma |

## Notes

Not probed, or smaller than a finding.

- The dialog of a delivered order does not show the carrier nor the tracking code (seen on 1036); the old page did. The price paid for the label is now only in the history.
- Buying a label when the request to cancel comes between starting and paying is refused with `not_now`, not `asked_to_cancel` (`payLabel`); nothing is paid.
- `startPreparing` on an order already in preparation whose customer asked to cancel answers 200 and changes nothing; criterion 31 says 409.
- A sale that changed in the CRM while its order waits for payment (`pending`) is no longer shown anywhere; "Vendas" had a mark and an explanation for it.
- "Sem pagamento" in the list also brings sales whose money was received (`saleFilters.unpaid`).
- "Pedido N foi pago." may be said late or wrongly in a column of more than 200, because it compares only the cards that came.
- A sale whose customer's data was erased stays in "Aguardando cliente" with "Falta completar", though it can no longer be completed.
- Where a conversation has no link to send, "Escrever" offers no email to whoever has a WhatsApp; the captures draw it that way, and the reply speaks of sending by WhatsApp in general.
- The dialog of an order in cancellation has no "Mover para…"; keeping the order is a choice inside it.
- The search placeholder says "Número, nome ou email", as in the capture, and it also finds by WhatsApp.
- Dragging, which the request asks for, is left to phase 3 by the plan.
