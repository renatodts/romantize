verified_sha: a41ffb2d19cc8e3fa1433595adc149b295057c4e
fix_pass_sha: 244cdd87dd3ac20390617e04af581ab5271037e5

**Verdict:** the change does what the request and the reply ask, except for one text. No path was found by which a customer's request cancels a paid order or returns its money. An order in cancellation whose delivery failed still tells the customer to arrange a new delivery.

| Request or reply | Built |
| --- | --- |
| "tire a opção de desistência pelo usuário" | `POST /cancel` on a paid order returned 409 `not_cancelable`, also with the old page's `{ "paid": true }` and while "Em cancelamento". The order stayed paid, with no refund |
| "faça ele mandar um email ou falar no whatsapp" | the order's page has both links, each with the order's number; `/ajuda`, `/envio-e-trocas` and `/termos` have them without a number |
| "do lado do painel [...] cancelar e estornar, com as opções de quem paga o quê" | not here: the plan leaves it to the thread "Cancelar e estornar pelo painel". The panel still cancels and returns the full value |
| "um botão comunicando a intenção", "sem cancelar nada" | "Pedir o cancelamento" asks once and only records the request; the order stays paid |
| "um email dizendo que o cancelamento está em progresso" | "Cancelamento em andamento" is queued for the customer, and a notice for the team (read in the code and covered by the unit tests, not seen in a mailbox) |
| "mudar o status para Em cancelamento" | the title of the order's page (seen), and the customer's list of orders (read in the code, not opened) |
| "dentro do período legal" | until the end of the 7th day after the delivery, in São Paulo (read in the code); an unpaid order returned 409 `not_withdrawable` |

How it was checked: the built site at 390 px, and the paid page also at 1280 px, with orders bought through the API. The delivered, period over, sent, undelivered and pickup states were stubbed in the browser, by changing the answer of `GET /api/orders/:number`. The 443 tests of `apps/api/src/store`, `apps/api/src/account` and `apps/web/app` pass. The browser tests, lint and types were not run. There are no captures to compare.

## Findings

1. **"Em cancelamento" still promises a new delivery when the delivery failed** (criterion 10: at any stage, "no promise to prepare or send"). `order-page.tsx` hides `Progress` only while the order is at the store (`isAtStore`: paid or preparing), so the text of `undelivered` stays.
   - Probe: a paid order, its answer stubbed with `stage: "undelivered"`, `withdrawalAskedAt` set and `canWithdraw: false`.
   - Shown under "Em cancelamento": "A transportadora não conseguiu entregar. Fale com a gente no WhatsApp para combinar a nova entrega.", and then "Recebemos o seu pedido de cancelamento, e a nossa equipe está cuidando dele."

## Notes

- `/ajuda`, `/envio-e-trocas` and `/termos` promise "devolvemos todo o valor", while the email and the order's page leave the amount to the team. True today; the panel's thread must revisit it with "quem paga o quê".
- A pickup order in cancellation still says in its summary "O lugar e o horário a gente combina pelo WhatsApp, depois do pagamento."
- The page does not read the order again by itself while "Em cancelamento", so the end of the cancellation shows after a reload; the customer gets an email.
- The team's notice is written only when "Empresa" has an email, as before; the panel marks the order either way.
- In "Em cancelamento" and after the period, "WhatsApp" in the text is not a link; "Ajuda no WhatsApp" below is.
- The team can still mark an order in cancellation as sent, and the customer then gets "Seu pedido foi enviado". That existed before.
- The panel still says "O cliente desistiu"; the plan leaves its name for the state to the other thread.
