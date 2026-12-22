verified_sha: 1ea351f3ff4a2c0a3ec2f454dfe88cbf402520cc
fix_pass_sha: db9e9407c1bfba3acb5cf7fe82acfaba0cf7d2bc

# Review: panel-new-order

**Verdict: not ready to turn on.** The request is built: a purchase is made with all its fields, changed and given up from "Pedidos", by the API of the CRM, behind its own switch. Four probes confirmed wrong behavior: two `## Must never` rows are broken (1, 3, 4), and a purchase given up can still become a paid order (2). The screens match the captures but for small measures. Switched off, no route asks and no button is there, by the code and the tests; the switch was not turned off in the browser.

**How it was checked:** the code and the contract were read in full. The probes were four throwaway Vitest tests in `/tmp/probe`, with the repository's own test store (an in-memory database) and simulated CRM. The screens were used in Chromium at 1280 x 850 and 390 px, scale 2, on a throwaway API at 5183. "Ver conversa" was reached with the simulated `/testing/crm/conversations`. The full test suite and e2e were not run.

## Findings

### Confirmed by a probe

1. **"Editar venda" gives the CPF and the address to the contact that nobody confirmed** (Must never "goes to somebody that the CRM had in the place of who was typed"; criterion 21). High.
   - Input: a sale typed for Olga Nery, with CPF and address; the CRM answers with Pedro Nery. The card says `typed: Olga Nery`, the link has `known: null`, and `can.edit` is `true`. `GET /sales/form?sale=` was read and sent back to `/change`, with only the discount changed from R$ 10 to R$ 5.
   - Returned: the form came with `name: "Pedro Nery"`, `cpf: "52998224725"` and Olga's address. After saving, `typed` is `null`, and the link of Pedro has `cpfHint: "•••.982.247-••"` and `Avenida Paulista, 1000`. Nobody was asked "É a mesma pessoa".
   - Where: `readSaleCards` (`can.edit`), `ofSale` and `changeSale` do not look at `buyer.held`; `finishAsked` then compares the contact of the CRM with itself.
2. **A sale that was given up still becomes a paid order, and its customer gets the email.** High.
   - Input: a sale received and whole, while no carrier answers, so its order is tried each minute. "O cliente desistiu" is answered `applied: true` (`told`). The carriers come back, and `completeSales` runs before `sale.lost`.
   - Returned: order 1001, `paid`, with emails queued to `olga@exemplo.com` and to the store. After `sale.lost`, the order is still `paid` in "A preparar", with an alert.
   - Where: `completeSale` and `completeSales` do not look for a loss in `asking` or `told`, and `loseSale` leaves `complete_at`.
3. **Erasing a person leaves their CPF and address in a sale that holds them** (Must never "outlives the wish of its person"; criterion 9). High.
   - Input: typed `olga@exemplo.com`, with CPF and address; the CRM answers with `pedro@x.com`. Then `forgetPerson("olga@exemplo.com")`.
   - Returned: `won_sales.buyer` still has the CPF, the address, and `held` with her name, WhatsApp and email.
   - Where: `forgetPerson` finds sales by the email and the contact of the sale, never by `buyer.held.email`.
4. **CPF and address stay in a refused change after the order was paid** (Must never "outlives ... its use": "they are emptied when an order paid the sale", of both tables). Medium.
   - Input: a change with CPF and address, answered by silence; the customer orders by the link; the retry ends it as `ordered`; the Pix is paid; `forgetBuyers` runs.
   - Returned: `won_sales.buyer` is `null`, but `sale_requests` has `state: "refused", problem: "ordered"` and the whole `buyer`, with the CPF. It goes only after 60 days: the sale left the board, so "Entendi" is no longer there.
   - Where: `tieOrder` empties only `won_sales`.

### Rows that differ

Measures in CSS px; the tables below have every row.

5. `novo.png`: header 73 high, not 66.
6. `novo.png`: rows of fields 75 apart, not 79.
7. `novo.png`: rows of candles 44 apart, not 48.
8. `novo.png`: "Desconto", "Frete" and "Total" 34 apart, not 30.
9. `novo.png`: 12 between the two payments, not 17.
10. `novo.png`: text of fields and of "Adicionar vela" at 15, about 14.5 and 14 in the capture; the last hint at 14, not 13.5.
11. `novo.png`: arrow of "Envio" pale, not dark.
12. `novo.png`: "Cancelar" 94 wide, not 83.
13. `novo.png`: shadow of the dialog smaller and lighter.
14. `board.png`: "Novo pedido" 141 wide, not 132, which moves the search and "Quadro / Lista" 9 to the left.
15. `sale.png`: "O cliente desistiu…" 162 wide, not 149; "Preencher pelo cliente" 200, not 196; "Editar venda" 134, not 131.
16. `mobile.png`: the "+" ends 8 from the right edge, not 16, so it is out of line with the cards.

## Captures

### novo.png, 1280 x 850

Sample names, prices and counts are data, and are not compared. The badge "teste" is there because the store is in test.

| What it draws | Result | Running |
| --- | --- | --- |
| Board behind, darkened | same | |
| Dialog: 1100 wide, centered, corners of 14 | same | 710 high, not 720: the sum of the rows below |
| Shadow of the dialog | differs | smaller and lighter |
| "Novo pedido", 22, semibold | same | |
| "×" at the right | same | |
| Header, line under it | differs | 73 high, not 66 |
| Two parts: 611 and 489, the right one beige, no line between | same | |
| "Cliente", "Entrega", "Velas", "Pagamento" headings | same | |
| WhatsApp, Nome: 240 and 313 wide | same | |
| Email, CPF: 313 and 240 wide | same | |
| "O cliente completa" in the empty CPF | same | |
| Fields: 38 high, white, beige border | same | |
| Text in the fields | differs | 15, not about 14.5 |
| Distance from a row of fields to the next | differs | 75, not 79 |
| "Envio" (dark, truck) and "Retirada" (white, store) | same | |
| CEP, Rua, Número: 143, 286, 114 | same | |
| Complemento ("Opcional"), Bairro, Cidade, UF: 152, 152, 152, 76 | same | |
| "Envio" select, name and price, 340 wide | same | |
| Arrow of that select | differs | pale, not dark |
| "Frete cobrado", 213 wide | same | |
| "O que ficar vazio, …" | differs | same words; 14, not 13.5 |
| A candle: name and size, "−" number "+", bold price at the right | same | |
| Distance from a candle to the next | differs | 44, not 48 |
| "+ Adicionar vela", whole width, 34 high | differs | text at 15, not 14 |
| Line above the values | same | |
| "Desconto", "− R$ 10" | differs, approved | a line to type on, and a space after "−" (Settled mid-build) |
| "Frete", value at the right | same | |
| "Total", 18, semibold | same | |
| Distance between those three | differs | 34, not 30 |
| "Enviar o link para pagar", "Pix ou cartão, pela loja", dark border, dot | same | |
| "Já recebi por fora", "O pedido nasce pago", light border | same | |
| Space between those two | differs | 12, not 17 |
| Footer: white, 69 high, line above | same | |
| "Cancelar", outlined, 40 high | differs | 94 wide, not 83 |
| "Criar e enviar pelo WhatsApp" with its arrow, dark | same | 4 wider |
| Everything fits, nothing scrolls | same | |

### sale.png, 1280 x 850, menu of the arrow open

| What it draws | Result | Running |
| --- | --- | --- |
| Name, "Venda do CRM", "×" | same | |
| Five steps, the first one on | same | orange, approved by AD-057 |
| "Agora: o cliente completa e paga", green message | same | the link is on its own line, from before this work |
| "Enviar para (48) …" with its arrow | same | |
| Menu: WhatsApp "pelo CRM" with a check, Email "pela loja", "Copiar o link" | same | opens over the next box, approved by AD-057 |
| "O dinheiro já entrou por fora?", its text, "Já recebi R$ …" | same | |
| "Cliente": WhatsApp, email, "Ver conversa no CRM" | same | |
| "Velas e valores", discount, shipping, total, "O link vale até …" | same | |
| "Histórico" | same | one made here says "Venda criada no painel", as criterion 6 asks |
| Footer, 40-high buttons, at the left "Preencher pelo cliente" and "Editar venda" with their icons | differs | 200 and 134 wide, not 196 and 131 |
| "O cliente desistiu…", outlined, at the right | differs | 162 wide, not 149; its red is approved by AD-057 |

### board.png, 1280 x 850

Only one card was made here: the cards of the other columns are from before this work and were not compared again.

| What it draws | Result | Running |
| --- | --- | --- |
| Side bar, "Pedidos" | same | |
| Search, "Quadro / Lista" | differs | same size, 9 more to the left |
| "+ Novo pedido", dark, at the right, 38 high | differs | 141 wide, not 132 |
| Filters | same | "Com problema" is red only with a problem |
| Five columns, name, count, line under it | same | |
| Card of a sale: name, "Venda", telephone, candles, total and "CRM", "Link enviado hoje, …", button with arrow, "…" | same | |

### mobile.png, 390 px

The second and third phones draw an order in preparation, which this work does not change; the menu and the page of a sale were opened in their place.

| What it draws | Result | Running |
| --- | --- | --- |
| Menu icon, "Pedidos", search, filter | same | |
| "+", dark square of about 38 to 40 | same | |
| "+" in line with the right edge of the cards | differs | 8 from the edge of the screen, not 16 |
| Tabs with counts, line under the one on | same | |
| Card, its button, "…" | same | |
| Menu from the bottom, with icon, title and detail | same | has "Editar venda", and "O cliente desistiu…" in red at the end |
| Page of a purchase, its button at the bottom | same | "Editar venda" and "O cliente desistiu…" are in its "…" |
| The form in the whole screen, one part under the other, button at the bottom (criterion 2; not drawn) | same | |

## Notes

Not probed.

- The request, "Já mande com todos os campos" and "E atualizar ali depois": built. CPF, address and way to send do not go to the CRM, as the contract has no field for them and the plan says.
- A loss that waited and ended because the sale changed keeps `in_doubt`: its card is titled "O CRM não respondeu", with the change only under it, and offers "Tentar de novo", which would give up the sale agreed again (19).
- In a sale whose contact is another, the menu and the footer still offer "Copiar o link" and "Preencher pelo cliente", and the API accepts a message with the link; the private data is not in it (21).
- After silence, a `422 sale_not_won` of a new purchase means that the sale was made and then lost, but "Deixar para lá" says "A venda não foi criada no CRM".
- "Editar venda" says that the link "vale por mais 30 dias" also when nothing changed and the link is valid, when it is not renewed.
- While a loss is `told`, the link of the customer can still be paid until `sale.lost` comes.
- A request typed with only a WhatsApp is not found when its person is erased by email, until it is tied to a sale.
- In "Editar venda", a candle that left the site makes "Envio" say "Não deu para calcular agora", without the reason.
- An expired sale with a candle that left the site is refused only after "Salvar": nothing beside the candle says so.
