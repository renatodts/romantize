verified_sha: 9eeb0685178d84bedb474fa6143ea3eb8a45cafc
fix_pass_sha: 556e45904d887d42e615c2773bad9dc9149a7861

# Review: orders in the team panel

**Verdict: not ready as it is.** The flow works from end to end: list, marks, sending, delivery, withdrawal, cancellation and refund. Seven faults were confirmed, and all but one are about paying for, canceling or describing a label. Findings 1 and 4 break a `## Must never` row. No real money is at risk today, because the code knows only the sandbox and the simulation. Fix 1 to 5 before stage 8.

How it was checked: the diff was read against the request, the plan and the reply in `## Answers`. Probes were throwaway tests in `/tmp/scratch/probe`, on the in-memory database with the repository's fake Melhor Envio. The pages were opened in the built app at 390 and 1280 px, with its simulated services and in-memory data. `e2e/orders.spec.ts` passes (4), and so do the unit tests of cancel, labels, progress, carrier-labels and migrate (113), admin and app (33). Without a login, the order routes answer 401, and a cancellation 403. The plan has no captures, so there is no capture table and no `differs` row.

## Findings

1. **High. Resuming a purchase can pay more than the person agreed to** (Must never "Pay for a label more than the person agreed to"; criterion 16). `buyLabel` in `labels.ts` skips the price check once `carrier_id` is saved, but the page still shows today's quote.
   - Probe: buy at 1700, payment refused (label stays in the cart); the quote falls to 1200, and `GET label` answers `priceCents: 1200`; `POST label {priceCents: 1200}`.
   - Returned: 200, and `me-1`, the cart item made at 1700, was paid. Expected: 409 `price_changed`, or a new item.
2. **High. The invoice key typed on a resumed purchase is dropped** (criterion 15). Same cause: the item already in the cart was made without the key.
   - Probe: buy without invoice, payment refused; mark the invoice as issued; `POST label` with a valid 44-digit key.
   - Returned: 200, label paid. The only request to the carrier had `invoiceKey: ""`, and `shipments.invoice_key` is empty. The parcel goes with the content declaration, and nobody is told.
3. **High. Sending by hand can drop a label cancellation that was asked for** (criterion 27, door 2). `markSent` clears `cancel_asked_at` when the label is `ready` and no other code is typed. The page offers "Marcar como enviado" in this state and says to leave the code empty.
   - Probe: buy a label; the carrier is silent; `label/cancel` answers 200 with `canceling: true`; `sent {carrier: "Motoboy", tracking: ""}`; the carrier answers again, and the job runs 3 times.
   - Returned: `canceling: false`, `by_hand: false`, and the label is still `ready` at the carrier. It is never canceled, so its price does not come back.
4. **Medium. One tracking answer without the label ends a paid one, and a second is paid** (Must never "Pay twice for one label"; criterion 18; door 2). `recordLabel` reads "missing from the answer" as "gone", and ends any `buying` or `ready` shipment that is over 7 days old, or whose cancellation was asked for. Only an unpaid cart item leaves by itself; a paid label lasts 20 days.
   - Probe: a `ready` label 8 days old; one job round in which `read` answers "gone", stubbed; then `POST label`.
   - Returned: shipment `canceled` while the label was `ready` at the carrier; the purchase answered 200; paid: `me-1`, `me-2`. It depends on Melhor Envio giving an incomplete answer, which could not be checked.
5. **Medium. Sending another way without a code tells the customer the unused label's code** (criteria 8 and 11; Must never "falsely"). An empty code falls back to the old one in `markSent`.
   - Probe: a ready label with code `ME111BR`; `sent {carrier: "Motoboy", tracking: ""}`.
   - Returned: page and email say "Vai por Motoboy. Código de rastreio: ME111BR". Also seen in the running app, by emptying the field: "por Motoboy. Código de rastreio: TESTE1001".
   - The same fallback means that a wrong code cannot be removed: `sent {tracking: "WRONG1"}` and then `sent {tracking: ""}` answers 200 and keeps `WRONG1`.
6. **Low. Going back to an earlier code sends no email** (criterion 11, "correcting the code SHALL send the first one again, with the new code").
   - Probe: codes `AAA`, `BBB`, `AAA`. Returned: the page shows `AAA`; the emails are `AAA`, `BBB`, so the last one the customer has is wrong. "Once for each code" in the same criterion allows it, so the plan has to choose.
7. **Low. The panel shows the agreed price, not the one charged.**
   - Probe: agreed 1700, the cart charges 1500. Returned: `priceCents: 1700` as "Preço da etiqueta". `addLabel` does not save the cart's price.

## Notes

- Probed, and the plan has to decide: after a label is replaced by a sending by hand, canceling the order leaves the label `ready` at the carrier, and the panel has no way to cancel it. Criterion 24 asks to cancel a live label; criterion 8 only asks for the warning, which is there.
- Probed, and the plan is ambiguous: delivered, customer gave up, team cancels. The order goes to "Concluídos" with `parcelOut: false`, and "O pacote voltou" answers 409, though the candles are still with the customer. Criterion 2 says both "canceled ones whose parcel is not back" and "canceled → Concluídos".
- After "Ainda não foi entregue" on a parcel with a label, the carrier is no longer asked, so its real delivery must be marked by hand. Same when the team corrects the code.
- Changing only the carrier sends no email, though the dialog says that the customer gets one.
- A customer who already gave up still reads "Se mudar de ideia, você pode desistir" in the delivery email.
- A pickup handed over reads "Entregue" in `/conta` and "marcado como entregue" in the history; the other pages say "Retirado".
- Before the preparation starts, with a label bought, "Desistir da compra" speaks of the return of candles that did not leave.
- If the cart charges more than the quote each time, the price shown is always the quote's, so `price_changed` repeats without showing the new price.
- If Melhor Envio's id is lost when an item is added, an unpaid copy stays in its cart until it expires. No money is lost.
- Nothing about Melhor Envio was checked against the real sandbox, as the plan says: the shape of the answers, "missing" labels and the signature's encoding are from the documentation.
- The approved architecture document was not opened, because no outside service could be called; only the plan's reading of it was compared.
- Pages at 390 and 1280 px: no sideways scroll in "Início", the list, the order in five states, three dialogs and the customer's page in three states. Tab reaches every control of a paid order.
- The migration only adds columns that are null or have a default, and one table; its test passes.
