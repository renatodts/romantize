verified_sha: 0ba72ae1330863b90e0ee3735643eeb3b9e5153a
fix_pass_sha: 2b8a7da58b0038a23cf6cb0cdbfdf1f26a6658e3

# Review: complete purchase, in the test store

**Verdict: does what the request and the plan ask, with four problems to fix.** No probe or reading found a double charge, a lost refund, an oversold candle or a stock error. Two problems tell the customer something false about money, one cancels a paid order against criterion 23, and one leaves a card order without the email the approved architecture asks for.

How it was checked: every changed source file under `apps/api/src/store` and `features/store` was read against the 32 criteria, the `Must never` rows, the quoted answer and the two approved documents. The running app was driven with Chromium at 390x844 and 1280x800: bag, side bag, checkout, card refused, Pix, card in 3 installments, cancel and refund, pickup, cancel before paying, a stale bag. The probes ran in `/tmp/claude-review/probe.ts`, on a throwaway in-memory database with the repository's fake gateway (`store.testing.ts`). The repository's own test, lint and e2e suites were not run.

The plan cites no captures, so there is no inventory table and no `differs` row.

## Findings

1. **An order paid by card gets no email until it is paid, and none at all if the card is refused after a review.** The approved architecture (binding), "Emails", asks for "Pedido recebido, com o Pix se for o caso" to the customer. `received()` is only called from `startPix` (`payments.ts`). Meanwhile the order page says "Você pode fechar esta página: o pedido fica reservado, e avisamos por email", and `/ajuda` says the order page "chega no seu email". Whoever closes the page has no link to the order.
   - Probe: order with `payment: "card"`; card answered `open`; then the gateway says `closed` and its notice arrives; then the hour ends and `tendOrders` runs. Returned: `awaiting_payment` with card `checking`, then card `refused`, then order `expired`; `outbox_emails` is empty.

2. **After a duplicate payment was returned, canceling the order shows twice the money.** `readOrder` (`orders.ts`) sums every refund of the order, and says `waiting` if any one waits, so money already returned is announced again as on its way.
   - Probe: order of R$ 83,90; the first card's answer is lost and not found after 5 minutes; a second card pays; the first one's notice arrives and it is refunded (`done`, email sent); then cancel while the gateway has not finished the second refund. Returned: `refund: { state: "waiting", cents: 16780 }`, so the page says "Estamos devolvendo R$ 167,80". Only R$ 83,90 is still to come back.

3. **Canceling an order the page shows as unpaid cancels it even when it was already recorded as paid** (criteria 22 and 23: "IF the Pix turns out to be paid THEN the order SHALL be paid and stay so"). If the notice or the job recorded the payment before the click, `cancelOrder` takes the paid path, though the question on the screen said "Nada foi cobrado". The comment there ("Then the customer sees that, and decides again") describes what does not happen. The money does go back. The window is the page's 5 second pause between readings. The API is not told what the customer agreed to.
   - Probe: `GET` the order: `awaiting_payment`; the Pix is paid and its notice arrives; `POST .../cancel`. Returned: `200`, `status: "canceled"`, `refund: { state: "done", cents: 8390 }`. When the payment is discovered during the cancel itself, the order does stay paid (read in the code).

4. **A payment returned at Mercado Pago before the store saw it as paid leaves its order open, and the customer is told it was a repeated payment.** `markReturned` cancels only an order already `paid`, and `returnedEmail` calls anything not `canceled` a duplicate. Rare: it needs the paid notice to be missed.
   - Probe: order with an open Pix; the gateway's answer goes straight to `refunded`; its notice arrives. Returned: order `awaiting_payment`, `refund: null`, and an email saying "Devolvemos R$ 83,90 ... Era um pagamento repetido. O seu pedido continua valendo, e nada muda nele." Nothing has paid that order.

## Notes

- Privacy text: `/privacidade` says that the store keeps "o tipo do cartão"; it keeps only installments, total and the refusal code (criterion 16), so the text is wrong, not the code.
- The refund email takes its amount from the gateway's `refunded` answer, the page from the amount saved when it was paid; if Mercado Pago changes `total_paid_amount` on a refund, a card with interest shows two amounts. Not probed.
- A paid answer whose reference or amount differs is closed and logged, never refunded, and nobody is emailed. This is the rule from before this stage.
- A card refused after the order's hour ended still shows the form until the next job round; paying then answers `not_awaiting`, shown as "Não tivemos a resposta do cartão", which is not the reason.
- After five refused cards the form stays on the page and only the next try says to use Pix.
- "24 hours at most" (criterion 20) is counted from the end of the order's hour, so it can reach about 25 hours after the charge.
- The simulated installments are rounded up, so "3 vezes de R$ 82,07" adds up to R$ 246,21 for a total of R$ 246,20.
- A canceled pickup order still says that place and time are agreed "depois do pagamento".
- `/natal-2026/belem/` shows no bag; taken as right, because the architecture keeps the Christmas readings without sale buttons, though criterion 2 says "every page of the site".
- Confirmed by probe: two cancels at once of a real order returned its unit to the stock once and asked for one refund.
- Confirmed on the screen: no sideways scroll at either width on any page visited; a stored bag with 8, 999, a sold-out size and an unknown one read as 3 with a note, 10, "Esgotada" and "Não está mais à venda", with only the first two in the total.
- Not checked: the real Card Payment Brick and its script addresses, the real sandboxes, keyboard use end to end, and the sample pictures inside the approved look, which the plan does not cite as captures.
- Test data: the driven orders and the temporary stock changes were made only in the in-memory database started for this review, which ended with it.
