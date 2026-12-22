verified_sha: 713c77511fc9d3e324780b73717672daa97d164e
fix_pass_sha: 23e1385866159a71f0ce54c474894aaffe7383a8

# Review: customer account

**Verdict: does what was asked, with 3 problems to fix, none of which loses or misstates money, stock or orders.** Account, password, saved addresses and order history work, and buying without an account still works. Each quoted reply in `## Answers` holds. The plan cites no captures, so there is no inventory. The only uncommitted change is the `**Review:**` line of `plan.md`.

How it was checked: the whole diff was read; the app ran at ports 4379 and 4380 with its in-memory database, in Chromium at 390 and 1280 px; and a script ran against a throwaway test database. Nothing was stubbed. Scripts are in `/tmp/scratch-rv` (`p.ts`, `b.cjs`).

## Findings

1. **A confirmation link that did not work says "Email confirmado" when the open account is already confirmed (criterion 13).** `ConfirmPage` in `apps/web/app/features/account/email-pages.tsx` turns every `410 link_expired` into the success page when `account.confirmed` is true.
   - Probe: confirmed account `conf-a@example.com` signed in; opened the link of `conf-b@example.com`. The page said "Email confirmado - conf-a@example.com está confirmado", with no offer of another link or account. `GET /api/account` of B still answered `confirmed: false`. An invented token (`/conta/confirmar#inventado`) gave the same page.
   - Expected: the page says the link does not work or is of another account, and offers another. Only opening again a link that worked says it is confirmed.
2. **An order is refused with a 500 when its account is erased while the order is being made, with "Guardar" marked (must never: "Make an account necessary to buy"; criterion 23).** The order's tie allows for an erased account (`SELECT "id" FROM customers`), but `rememberPurchase` in `apps/api/src/account/addresses.ts` then inserts an address for it and undoes the whole order. Its comment says it "never stops the order". The window is the shipping quote between reading the session and writing, so it is rare. No order is left behind, and by the code a retry gets `409 signed_out` and can go on.
   - Probe: `createOrder` with a signed-in customer whose row no longer exists. `remember: false` made order 1001 without a tie. `remember: true` threw `violates foreign key constraint "customer_addresses_customer_id_fkey"`, and the count of orders stayed at 1.
3. **When another account is signed in at the moment of paying, its main address is not chosen nor quoted (criteria 9 and 21).** In `submit` of `apps/web/app/features/store/checkout-page.tsx`, `leaveAccount(kept)` and `keepIn(account)` run before the page is drawn again, so `startingAddress` still sees the address of the first account in `latestForm.current` and gives none.
   - Probe: checkout opened as A with its saved address; the cookie changed to B's, who has a main address "Rua B, 1"; "Pagar com Pix". The page named B and removed A's data, and no order was made, all as asked. But "Outro endereço" was chosen, CEP and street were empty, and shipping was "a calcular". B's address was listed, so B can choose it by hand.

## Notes

- Criterion 18: `/conta/recuperar` promises an email before sending without the test note, which appears only after it is sent; `/ajuda` promises both emails and never has the note.
- Criterion 16: the email and the page of the new password say that an unconfirmed account loses its data, but not in so many words that confirming avoids it; `/conta` implies it with "antes de confirmar".
- `/conta` says "Mandamos um link" even when the daily limit stopped the email at sign-up.
- `PUT /api/account/details` was built where the plan's surface says `PUT /api/account`; `POST /password` answers the account and `/recovery` answers `test`, where the plan says nothing.
- Not probed: when the server refuses a field of a saved address, or the session ends, the checkout forgets that the address was saved, so "Comprar sem esta conta", if used after that, would leave the account's address in the form.
- Five recovery requests by a stranger use up the day's emails of that address, so its owner cannot recover the password that day; the plan accepted this limit.
- The recovery answers the same for any email, but does more work when there is an account; the difference in time was not measured.
- The session is renewed at most once a day, so it lasts 29 to 30 days after the last visit.
- An account whose email starts with more than 120 characters gets, by criterion 16, a name that `/conta/dados` refuses to save again until shortened.

Checked and right, by probe: the same order comes back after the session ends, with or without the account and "Guardar" (criterion 9); an order without `account` made inside an unconfirmed session is not listed there; a new password on an unconfirmed account erases name, WhatsApp, CPF and addresses, ends the stranger's session and the old password, and brings both orders back; a used link answers 410; erasing keeps all orders and leaves no session. At 390 and 1280 px, orders, addresses and data have no sideways scroll and no control under 44 px.
