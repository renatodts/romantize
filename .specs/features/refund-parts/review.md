verified_sha: 25c67349c7ca914d147ccdfcc00f96036b7560c0
fix_pass_sha: ff1a8bf3caffe3b5e0d57512354d6ae970af7f59

# Review of refund-parts

**Verdict: fix before merging.** What was asked for is there: the team cancels and refunds in the panel, chooses who pays the delivery and the way back, and an order whose customer gave up is "Em cancelamento" until the team resolves it. No path was found that returns money twice, returns an amount other than the one agreed to, or loses stock. Four problems were confirmed. All are about what the customer or the team is told: three misstate money to the customer, and one can lead the team to keep money that the renewed period gives back.

How it was checked: the request, the later reply and the plan read against the code, and four probes in `/tmp/probe/p.test.ts`, over the in-memory store and its fake gateway. Neither the suites nor the browser tests were run again. Nothing was checked at the real Mercado Pago.

## Findings

1. **The dialog gives a last day that has already passed, when the customer asks again in the renewed period** (criterion 11; must never "Keep money that the law gives back, without anyone noticing"). "O cliente vai ficar com o pedido" gives 7 more days, and its text promises them. Recording the new request empties `withdrawal_closed_at` (`recordGaveUp`, `progress.ts`), so `lastDay` goes back to the delivery plus 7. `withdraw` already did the same, but the dialog is the first to tell the team who gets everything back by that date.
   - Probe: delivered 9 days ago; `gave-up` for 3 days ago; `kept`; `gave-up` for today, 2026-12-22, which is accepted.
   - Returned: `withdrawUntil` was 2026-12-29 after `kept`, and 2026-12-20 after asking again. From that value `cancel-dialog.tsx` writes "Se o cliente avisou até 20/12/2026 que desistia, a lei manda devolver tudo", about a request of 22/12 that the system took as in time. The sentence was read in the code, not in a browser.

2. **When the rest of the money is returned later, the email states the whole amount as if it went back now** (must never "Tell the customer an amount that is not the one that went back"). `markReturned` in `payments.ts` sends `chargedCents` in a second email.
   - Probe: total 83,90, canceled with the delivery on the customer; then the gateway reads `refunded` and its notice arrives.
   - Returned: first "Devolvemos R$ 65 do pedido 1001", then "Devolvemos R$ 83,90 do pedido 1001". Only 18,90 went back the second time, and the two add up to 148,90.

3. **The refund of a repeated payment is described with the costs kept from the other one** (criterion 9). `partOf` in `emails.ts` and `isPart` in `announce.ts` look at the order's refund, not at the payment that the email is about.
   - Probe: an order paid twice; the refund of the second payment is refused for lack of balance; the team cancels with the delivery on the customer; then both refunds go through. The second payment was put in the test database by hand.
   - Returned: for the second payment, returned whole (`cents` null, nothing kept), "Devolvemos R$ 83,90 [...] Descontamos do valor pago: Frete da entrega: R$ 18,90". Nothing was taken from it.

4. **With interest, what the customer reads does not add up** (criterion 9; Problem: "The customer reads how much comes back and why"). The interest that is not returned is shown only in the team's dialog.
   - Probe: card, total 83,90, charged 85,90, canceled with the delivery on the customer.
   - Returned: refund 65,00 with `kept` 18,90 and 0. Both emails say "Descontamos do valor pago: Frete da entrega: R$ 18,90", but 85,90 less 18,90 is 67,00. The missing 2,00 is not mentioned. The amount itself is what criterion 2 asks for; the explanation is what is wrong. The order's pages use the same two costs.

## Notes

- Plan conflict: after a day in doubt, any `partially_refunded` ends the refund as the full part (`asked_at IS NOT NULL` in `markPartly`), even one a person made for a smaller amount. Criteria 5 and 6 allow it; the must-never row says a person confirms.
- A refund handed to a person is not in "Para cuidar" and has no mark in the list; after the one email, only the order's own page shows it.
- A part whose first step, reading the payment's id, gets no answer counts as asked for, so after a day it can go to a person without ever having been requested. Safe, but noisier.
- The history says who paid only when it was the customer; criterion 13 says "who paid each cost".
- The button is "O cliente pediu para cancelar", and the plan says "O cliente desistiu". It fits the owner's later reply; the plan was not updated.
- The email of a recorded withdrawal says it was received and what comes next, but not that the cancellation is in progress, as the reply asks. That email belongs to the other branch; check it after the merge.
- `keptEmail` still tells the customer to give up again "na página do pedido"; check it against the other branch too.
- "0" or "0,00" as the price of the way back is refused; only an empty field means nothing to deduct.
- If the order was canceled by someone else while the dialog was open, it closes without saying why.
- For an old order without `paid_by` and with more than one refund, `readOrder` takes the kept costs from whichever refund comes first.
