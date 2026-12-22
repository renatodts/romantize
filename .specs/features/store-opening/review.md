verified_sha: 136b9bd66dd6570883d8effa52970bdece0fa2fc
fix_pass_sha: 9549acbef26ea5ae50b42629a311f9b2e653eebc

# Review: getting the store ready to open

**Verdict: not done yet.** The core holds: nothing charges today, `live` sells only when complete and at its address, beta works as before, the home sells, and the texts are marked provisional with the return freight left open. Four things that the plan forbids or requires are broken, and each has a probe below. The one to fix first is 1: following the guide as written, the person moving the domain checks two Christmas addresses that do not exist and never checks two that are printed.

Checked by reading the diff and the code around it, the running site (own copies on 5173-5176, in memory, selling and not selling), and four throwaway tests on PGlite outside the repository. The unit tests (557) and the type check pass. The browser suite (`npm run e2e`), lint and the build were not run. Not checkable here: the restore on the server, the owner's list, and any real account.

## Findings

1. **`docs/opening.md`, step 3.2, names Christmas addresses that do not exist.** It says to check `/natal-2026/belem`, `/natal-2026/estrela` and `/natal-2026/redencao`, "printed in QR codes". The printed ones (`print/natal-2026`, `docs/pages.md`, `routes.ts`) are `belem`, `grande-alegria` and `tesouros`. The pages themselves are right.
   - Probe: `GET /natal-2026/<name>/` on the built site: `belem` 200, `grande-alegria` 200, `tesouros` 200, `estrela` 404, `redencao` 404.
   - Breaks criterion 9, and the check that protects "Change the Christmas addresses".
2. **A customer who paid loses the order when `SITE_URL` is empty or is not an address.** `readStore` answers null before it looks at the real orders, so the order page, cancellation, refunds, emails and parcels stop. The plan says that with a real order the store is always served and "a wrong setting only stops new purchases".
   - Probe: one paid real order, `STORE_MODE=live`, then `GET /api/orders/1001` with its key. `SITE_URL` unset: 503 `store_off`. `SITE_URL=romantize.com`, without `https://`: 503 `store_off`. `SITE_URL=https://beta.romantize.com`: 200, `paid`.
   - Breaks criterion 5 and the second `Must never` row. `store.ts`, `readStore`.
3. **A Mercado Pago account that does not say whose it is counts as a real one.** `accountOf` calls an account a test one only when it has the tag `test_user`; an answer without tags, name or id becomes "not a test", and the live store asks for a payment. The function's own comment says that anything but a clear yes is a no, which is safe only for the test store. `check-store` uses the same function, so from reading it would print it as `ready`, "no name (no id)".
   - Probe: a local server answers `{}` to `GET /users/me`. `accountOf` gave `{"test":false,"name":"no name (no id)"}`, and `onlyRealAccount(...).createPix` went on to `POST /v1/orders` and returned a Pix.
   - Breaks criterion 3 ("or cannot say whose it is"). An error or silence from Mercado Pago is refused correctly. `gateways.ts`, `accountOf`.
4. **A label already begun for a test order is bought by a live store.** The check of the kind is in `prepare`, which `buyLabel` skips when the parcel already has a label in the cart.
   - Probe: test order paid, label refused at payment (409 `label_refused`, it stays in the cart), then the store turned live and `POST label` again: 200, and the label was paid (`paid: ["me-1"]`). Expected 409 `no_label`.
   - Breaks criterion 6. Limited in practice: the probe's fake uses one account for both stores. By reading, real Melhor Envio should not know a sandbox label, so no money would go; a simulated label would go through.
5. **Capture, "Sacola (0)"**: its right edge is at 1878, and the capture has 1888 (about 7 px at 1440). Older than this work.

## Capture inventory

### home-doc.jpg, 1440 x 900, drawn at 1920 x 1200

Positions in px of the capture. Running screen at 1440 x 900 and scale 1.33, cookie question answered, first photo. "Selling" is the store on, the other state is the store off. Up to 3 px is `same`.

| Drawn | Result | Running screen |
| --- | --- | --- |
| Menu icon, three thin white lines, at 32, 33 | same | 1 px to the right |
| Wordmark, white, at 96, 26 | same | 1 px to the right |
| "Pesquisar", white capitals, at 845, 40 | same | |
| Line under it, 845 to 1098, white | same | |
| "Entrar" | differs, approved | "Conta" while selling, absent otherwise (`customer-account`, criterion 10) |
| "Ajuda" | differs, approved | same type and height; x 1623 against 1720, moved by "Conta" and the bag |
| "Sacola (0)", text and size | same | absent while not selling, approved (AD-016) |
| "Sacola (0)", right edge at 1888 | differs | 1878. Older than this work |
| No "Todas as velas" in the header | differs, approved | it is there (`new-storefront`, differences) |
| Space between the header's links, about 29 | same | |
| Header transparent over the photo | same | |
| Photo in the full window, darkened | differs, approved | another picture, the candle Doce Entardecer: the owner's photo of 2026-12-22 (`docs/dev/banners-todo.md`) |
| "Pequenos Rituais", light capitals, centered, 705 to 1217 | same | |
| "Três fragrâncias para desacelerar", centered, 795 to 1124, y 528 | same | |
| "Ver a coleção", underlined capitals, y 585 | same | not selling: x 896, as drawn |
| "Ver a coleção" alone and centered | differs, approved | selling: at x 837, with "Comprar" at 1002, same type, line and height; the pair is centered (this plan's differences, AD-045) |
| Index: four names, first one bold, at 599, 842, 950 and 1157, y 1109 | same | |
| WhatsApp button, white, thin border, round corners, right edge 1888, 1120 to 1168 | same | 3 px wider |
| Fits in the window: one photo | same | |

## Notes

- `/privacidade` says that the internet address is used "por alguns minutos" against abuse: some limits keep it for an hour (`newOrders`, `charges`, `signUps`, `recoveries`), and each login keeps it with the session, as the account part of the same page says.
- `/termos` and `/envio-e-trocas` depend on `selling` alone, so while sales are paused they say "O site ainda não recebe pagamentos" and drop how to cancel on the order's page, though paid orders exist. `/privacidade` already handles that case.
- With a real order and `EMAIL_FROM` of `resend.dev`, the live store still tries to send with it, and by reading would give each email up after 23 hours instead of waiting. Not probed.
- `MERCADO_PAGO_PUBLIC_KEY` starting with `TEST-` is not refused with a real token. Cards would likely fail; no false payment seen.
- `check-store` ends with 0 when a service was only "not checked", as the plan allows, and calls a Melhor Envio token that ends tomorrow `ready`, with its date.
- `chargeCard` ends the open Pix of an order before it refuses the order for being of the other kind.
- In the panel of the home, pressing "Adicionar" again within 2 seconds does not restart the time of "Adicionado".
- A size that is not for sale for lack of measures shows "Esgotada neste tamanho" in that panel, beside another size that is for sale. By reading.
- Confirmed on the running site: "Comprar" at 1440 and 390 px, by keyboard, no sideways scroll, focus given back, "Já está no limite" at 10 units, and no "Comprar" in a collection without stock; the frame, https and script headers on 16 addresses; 413 over 10 kB, chunked too, and 429 after 120 contacts.
- The plan's shape names `quick-buy.tsx`; the file is `quick-buy-list.tsx`.
