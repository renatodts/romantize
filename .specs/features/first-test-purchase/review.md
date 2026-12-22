verified_sha: c9409f715f29ab6e6668fd97d8b4393fca1dcc0b
fix_pass_sha: 9f395487d0ca5c2883dd5e6ec41d363c7425b468

# Review: first purchase, in the test store

**Verdict:** the purchase works from start to end as asked (candle, CEP, shipping, Pix, paid by itself, emails queued), and no way was found for the test store to charge real money or change the team's stock. It is not ready to connect to the Mercado Pago sandbox as it is: two "Must never" rows break when the gateway or its account check is briefly out of reach (findings 1 and 2). Two more defects are in the checkout (findings 3 and 4).

Checked with the built site and the simulated store at 390 x 812 and 1280 x 800, with throwaway tests on an in-memory database, and by reading all the code. `npx vitest run` (247 tests) and `npm run typecheck` pass. Not run: lint, build, `npm run e2e`. No real service was reached. The only quoted reply in `## Answers` is a mandate to decide without asking; nothing built breaks it. The two source documents were read in full. The plan cites no captures, so there are no capture tables and no `differs` rows.

## Findings

1. **A payment that was made is dropped when the Mercado Pago account cannot be read for a moment after a restart.** (Must never "Lose a payment that was made" and "Charge twice"; criteria 1b, 17, 19)
   - Cause: `onlyTestAccount` (`store.ts`) answers with the simulation when `/users/me` fails. `askGateway` (`orders.ts`) sees that the name differs from the payment's provider and answers `closed`. It cannot tell "the credential was changed" from "not known yet". The account is asked again after every start of the API, so any deploy can meet this, and the job asks at once.
   - Probe: real `onlyTestAccount` and `mercadoPagoTest` against a local server. Order made, Pix `ORD1` open; `ORD1` then `processed` / `accredited`; a new `onlyTestAccount` (the restart) with `/users/me` answering 503; signed notice for `ORD1` sent.
   - Returned: the notice got 200 and was marked processed, payment `ORD1` became `closed`, the order stayed `awaiting_payment`. With the account back, the job and the order page did not recover it. `POST /orders/1001/payment` then gave a second Pix; paying it left the order paid with two accredited payments, `ORD1` still `closed` (by reading, no log line reports the double payment). Without the second Pix (state set by SQL), the order went to `expired`.
   - Expected: "could not be read" is a gateway that did not answer. The payment stays open, and the notice stays unprocessed.

2. **After an order is given up at 24 hours, the job never asks about its payment again.** (Must never: "a job also asks the gateway about every open payment"; criteria 18 and 19: "IF a payment appears after it expired THEN the order SHALL become paid")
   - Cause: `tendOrders` only reads open payments whose order is `awaiting_payment`.
   - Probe: fake gateway, payment paid there but the gateway silent, order 25 hours past its time, job run; then the gateway answers and the job runs twice more.
   - Returned: order `expired` with its payment still `open`, before and after the gateway came back. Only a notice or someone opening the order page would find it, and without `MERCADO_PAGO_WEBHOOK_SECRET` no notice is accepted. Meanwhile the page says "nada foi cobrado".

3. **Trying again after a lost answer can make a second order, although the page says it cannot.** (criterion 10; the message "o mesmo pedido não é feito duas vezes")
   - Cause: `keyFor` compares the text as typed, and `tidy` rewrites a field when it loses the focus. Sending with Enter inside CPF, CEP or WhatsApp sends `52998224725`; the failure moves the focus, the field becomes `529.982.247-25`, and the same order gets a new key.
   - Probe: browser, CPF typed last and Enter pressed, first answer of `POST /api/orders` dropped by Playwright after the API handled it, then "Pagar com Pix".
   - Returned: two keys, both 201, orders 1003 and 1004. By reading only: with one unit left the retry gets `sold_out` because of the customer's own first order, and each order queues its own "Recebemos seu pedido".

4. **A changed CEP keeps the street of the old one when the lookup fails, and the order is accepted.** (criterion 5)
   - Cause: `checkout-page.tsx` leaves street, district, city and state filled when a new CEP gets no address.
   - Probe: CEP 01310-100 filled the form with Avenida Paulista; CEP changed to 88010-000 with the lookup stubbed in the browser as 503; option chosen and paid.
   - Returned: order made for "Avenida Paulista, 1000, Bela Vista, São Paulo, SP, CEP 88010-000", with the shipping quoted for Florianópolis. The page only says "Preencha os campos abaixo", over fields that are already full. The code takes the same path for a CEP that does not exist.
   - Expected: what the old CEP filled in is cleared; what the customer typed can stay.

## Notes

- Refused forms count in the limit of 10 orders an hour: ten 400 answers, then 429 (seen). The criterion says requests, so it is as written, but a customer correcting a form can be locked out for an hour.
- The team's email has no CPF, and orders are not in the panel until stage 7, so whoever issues the invoice can only read the CPF in the database.
- The emails say "responda a este email", but no reply address is set; from `onboarding@resend.dev` a reply does not reach the store (read).
- The approved architecture gives a WhatsApp link to "Página do pedido e emails"; the emails only mention WhatsApp, without a link.
- `GET /orders/:number` has a limit of 60 a minute per address and 1200 for all, which the Surface table does not list.
- The order page answers any 429, 500 or 503 `store_off` on opening with "Confira a internet".
- Criterion 14 says "the time left"; the page shows the time it ends ("até as 02:20").
- If only the days of the chosen option change between the quote and the order, the order is made with the new days without a warning; only prices are compared.
- `tendOrders` asks the gateway one payment at a time, 8 seconds each when it is silent, and the emails wait for it to end.
- Per-address limits use the last `X-Forwarded-For` entry: right behind one proxy, shared by everyone if another is put in front. Not checked on the server.
- `test_payer@example.com` and `APRO` match Mercado Pago's page, read on 2026-12-22.
- Still open from criterion 24, outside the repository: the switch on the test server, the check with the real sandboxes and the single message to Renato. `docs/development.md` lists every variable.

## What was seen working

- Purchase at both widths: "Comprar" first and WhatsApp second, wrong CPF named and focused, options cheapest first, total before the button, QR code, and the page turning to paid by itself. No sideways scroll on the checkout or the order page.
- By reading, with the existing tests passing: prices and shipping recomputed, the size row locked while units are counted, test orders never writing to `stock`, a key compared by digest, signed notices only, a migration that only creates tables, emails held back from strangers, and no Google tag on the purchase pages.
