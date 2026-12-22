verified_sha: 8491abfda9242bec42ac55e1f54e136b090b8a13
fix_pass_sha: 176f5ea1a2841175d4b757af010e663a81c67b7d

**Verdict: not ready - one fix pass needed.** The contract of S5 and each quoted reply hold, the last one included (a received sale that is lost and won again keeps its prices, with 30 new days). Six problems were confirmed by a probe: one cancels another customer's sale, one leaves an order untold with a button that does nothing, one lets a customer pay twice, one can stop the reading again for good, one stops a customer from completing a sale, one keeps data that a customer asked to erase.

Checked: the whole diff against the request, the two contracts, the answers and the plan. The probes ran on throwaway in-memory databases (Vitest, and the app started by hand on 4179 and 4180), kept in `/tmp/probe`. At this commit the 709 unit tests pass, and so do the 6 browser tests of `e2e/sales.spec.ts` and `e2e/team-sales.spec.ts`. The rest of the browser tests, lint and typecheck were not run.

Screens: `captures/` does not exist and the plan says that no capture came, so there is no capture table and no `differs` row. The three new pages were opened at 390 and 1280 px and looked at. The two of the panel do not scroll sideways there, and the browser tests check the same of the page of the sale.

## Findings

1. **Somebody erasing their account cancels and erases the open sale of another person.** Must never "Keep what a customer asked to erase", criterion 21. `forgetPerson` (`apps/api/src/integration/contacts.ts`) takes the sales of every contact that was ever erased, not only of the ones of this email.
   - Probe: Ana (`ct_1`) erases her account. Later `sale.won` `deal_new` comes with `ct_1`: `applied: true`, `waiting`, with a link. Then Bia, with another email and no tie to Ana, erases hers.
   - Returned: `deal_new` is `lost: true, erased: true` with name, WhatsApp and email empty. Version 4 of it answers `applied: false, state: "canceled"`, so superbaileys cannot bring it back.

2. **"Tentar de novo" does nothing for an order that was first recorded as simulated.** Criterion 18; must never "Lose a change of an order". `retryOrders` (`integration/outbox.ts`) only takes `accepted IS NULL OR accepted < version`, and a simulated one has `accepted = version`. This is the path of the test store: simulated today, with an address later.
   - Probe: an order is simulated without an address; the address is set and answers 400 for 73 hours, so it stops; then the address answers 200, `retryOrders`, and a round.
   - Returned: 0 messages received, and the order is still in `stopped` with "resposta 400". Only a new change of that order would start it again.

3. **A customer can still pay a sale that was received or lost, when the message came during the review of a card that is then refused.** Must never "Charge someone who already paid", criterion 22. The message waits in `next`, and nobody ends the order when the card is refused. `startPix` does not look at the sale.
   - Probe: an order by card in review; `sale.won` version 4 with `received: true, receivedCents: 6500` answers `pending: true`; the card is refused; `settleSales` and `tendOrders` run; the customer asks for a Pix (`POST /orders/:number/payment`) and pays.
   - Returned: 200 with a Pix, then `status: "paid"`, `totalCents: 8390`, 0 refunds. The money came twice. The team gets the `changed_after_order` email, which does not say that it was paid twice. The same with `sale.lost` in the place of `received`: the lost sale is paid.

4. **One change with a NUL character stops the reading again for good.** Criterion 27 ("a change it cannot take SHALL be recorded with why and not hold back the others"). `readContact` and `readId` (`integration/messages.ts`) let `\u0000` through and Postgres refuses it, which is not a `WrongField`.
   - Probe: a page of the feed with contact `a`, name `"Ana\u0000"`, and contact `b`; two rounds.
   - Returned: both rounds end with `invalid byte sequence for encoding "UTF8": 0x00`; the point stays `null`, `b` is not stored, and nothing is listed. The same contact as a message answers 500, which by the contract stops the whole queue of superbaileys and is tried again for 3 days, in place of a 400.

5. **The page of a sale refuses every confirmation after the agreed shipping or `received` changes while it is open.** Criteria 7, 8 and 10. On `price_changed` `sale-page.tsx` reads the sale again but not the shipping, so it keeps sending the old one. The checkout asks again (`askAgain`) in this case.
   - Probe, in the browser: the page is filled in with a carrier chosen; version 2 comes; the button is pressed 3 times.
   - Returned, `shippingCents` 1500 to 1000: 409 `price_changed` three times, always sending 1500, with the total still R$ 80. Returned, `received` false to true: 409 three times, always sending 4320, while the page shows "Total já pago R$ 65". The customer is told to check the new total, which never appears. Only another CEP or opening the page again gets out of it.

6. **A sale with a payment open when its customer erases the account keeps their data for good.** Must never "Keep what a customer asked to erase", criterion 21. The sale is passed over because an order waits, and nothing comes back to it when that order ends unpaid.
   - Probe: Ana has a sale with an open Pix and erases her confirmed account; the order expires; the jobs run; then version 4 of the sale comes.
   - Returned: after the order expired, the sale still has the name, WhatsApp and email, `lost: false, erased: false`. Version 4 answers `applied: true` and writes them again. The privacy page promises that the agreed purchases that nobody paid are erased.

## Notes

Read in the code, not probed.

- A new sale that names an erased contact stores the name, WhatsApp and email again, in the sale. The plan only speaks of messages about the erased records; whether a new sale is a new consent is for a person to say.
- `forgetPerson` clears `next`: if a version with `received: true` waits and its order just ended, erasing before the next round (15 s) would drop that money without a warning.
- The customer's page of an order received outside and returned in part (`Refund` in `order-page.tsx`) shows only the amount, without what was taken from it. The email and the page of a Pix or card show it.
- When superbaileys or the team says that the money came, the open order is canceled with the usual email, "Nada foi cobrado", to somebody who just paid.
- A version kept for later (`pending`) is listed in "Integração" as "Nada a mudar".
- `orderKinds` counts test sales and contacts but not real ones, so a real store with sales and no order yet is not recognized as real.
- `GET /products` does not ask for a photo, and `readItem` does: a size without one would be `open` there and `not_for_sale` in the sale.
- The feed runs after the sending in the same minute, so a long queue with slow answers delays the reading again.
