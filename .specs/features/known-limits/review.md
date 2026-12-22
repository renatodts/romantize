verified_sha: dfb379faa81261692ed25ab13117314f2ff733a3
fix_pass_sha: 2f80badb91c75effb17d3825d1493afa5fe63421

# Review of the known limits

**Verdict: not ready as it is.** All six points do what was asked in their main path, and the contract with superbaileys is untouched. Three problems are confirmed: one breaks a `## Must never` row, one leaves someone who paid without the promised email, and one leaves the wrong "takes no payments" text in a case where the store pauses itself.

Probes ran as throwaway vitest tests in `/tmp/review-CG79`, on the in-memory database with the repository's own fake gateway. Nothing in the running app was touched.

## Findings

### 1. The customer of a lost sale is told that their money came (Must never, row 3; criterion 10)

`markReceived` (`apps/api/src/store/sales.ts`) cancels the open order with the "received" email before it knows whether the mark will be accepted. If the sale already has a loss waiting (`next.lost`), because a card was in review or the gateway was silent, ending the payment applies the loss, and the mark is then refused. The email is already queued. The panel shows "Já recebi o pagamento" in this state, since the sale is still `paying`.

- Input, card: `sale.won`, order by card in review, `sale.lost` version 4 (answer: `paying`, `pending: true`); the card closes at the gateway; the team posts `/sales/:id/received`.
- Input, Pix: the same with an open Pix and a gateway that is silent during `sale.lost`, then answers again.
- Returned, in both: `409 not_now`; the sale is `canceled` with `received: false`; the order is `canceled`; and the queued `order-canceled` email says "Recebemos o seu pagamento, combinado pelo WhatsApp... Falta só confirmar os seus dados e a entrega, para prepararmos as velas", with the link of a sale that is over.
- Expected: no such email when the mark is refused. Before this change that email said "Nada foi cobrado."

### 2. When the card's review outlives the hour, the person who paid gets no email (criterion 9)

`tendOrders` checks the card and, in the same run, expires the order if its hour is over. `settleSales` only looks at orders in `awaiting_payment`, so it never cancels this one and nobody writes the email with the link.

- Input: order by card in review; superbaileys sends `sale.won` version 4 with `received: true`; the order's hour passes; the card closes; `tendOrders`, then `settleSales`.
- Returned: order `expired`; sale `waiting`, `received: true`; the only email in the outbox is `order-received-card`.
- Expected by criterion 9: the email that the payment came, with the sale's link. By the code, the page of an expired order also says "Se ainda quiser, é só comprar de novo" to this person.
- The missing email predates the change, but criterion 9 promises it. `money-outside.test.ts` walks this same path and checks only the sale.

### 3. A store that paused itself for lack of `AUTH_SECRET` still says that it takes no payments (criteria 12 and 13)

`hasStore` is `selling || accounts`. In `main.ts`, accounts exist only when the panel settings do, and those need `AUTH_SECRET` and a good `SITE_URL`. Both are also in `liveGaps`, so losing either one is a way for the store to stop selling while it goes on serving its orders. Then `selling` and `accounts` are both false.

- Input: database with a real paid order; `readStore` with every live setting except `AUTH_SECRET`; `readCatalog` with `accounts` false, as `main.ts` gives it.
- Returned: a store that serves orders, a catalog with `selling: false, accounts: false`, and `hasStore` false. That is the `off` state, in which `/termos` says "O site ainda não recebe pagamentos." and `/envio-e-trocas` and `/ajuda` leave out how to cancel.
- Expected: the paused texts. The catalog does not tell a store that is off from one that only serves orders. The usual pause, by an empty preparation time, works.

## Notes

- By reading: an open Pix whose gateway is silent past the hour can end as in finding 2; not probed.
- By reading: if the customer or the team cancels in the seconds before `settleSales` runs, the email says "Nada foi cobrado neste pedido", without the sale's link. It is true, but does not help who paid.
- By reading: if the customer confirms the sale again between the two steps of `markReceived`, the mark is refused after the "received" email was queued; same cause as finding 1.
- `too_many_waiting` points to "o link que está no seu email", but an order whose Pix could not be created has sent no email yet, and in the test store only the team gets emails.
- People behind one shared address count as one visitor, and the refusal then speaks of an order that is not theirs. The hourly limit already works this way.
- A visitor on IPv6 can change address inside their own network and is counted anew; the limit of 100 an hour for everyone still holds.
- In the test store the "received" email opens with "nada foi cobrado e nada será enviado", as every test email does.
- Points 1, 3, 4 and 6 of the request: no wrong behavior found. `docs/integration.md` did not change, and the legal pages are still listed as waiting for Renato.
- Probed and refused, as it should be: the same size sent three times in different letter case, 10 units each, to pass the limit in one order (`400 invalid`, nothing held).
- The panel's question before canceling an unpaid order still says "Nada foi cobrado", also when a received sale waits behind it.
