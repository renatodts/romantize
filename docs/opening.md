# Opening the store

The steps from an empty production environment to the first real purchase, in order. Nothing here was done yet. Steps marked **owner** need the project owner: his accounts, his money or his decision. Never do them for him, and never ask him to write a secret in a conversation: he pastes each one in Coolify himself.

Do not move `romantize.com`, set `STORE_MODE=live` or buy anything without his explicit go-ahead for that step.

## 1. Before anything

1. **Owner**: approve the texts of `/privacidade`, `/termos` and `/envio-e-trocas`, and answer what is open in [dev/copy-todo.md](dev/copy-todo.md): who pays the return freight, what happens to the candles that come back, for how long the Christmas contacts are kept. Then take the "Texto provisório" notice off.
2. **Owner**: fill in the panel. "Início" lists what is missing.
3. Try a whole purchase on beta with his test accounts: Pix, a card that is approved, one that is refused, a refund, a label. The documentation is all that was followed so far.
4. **Owner**: create the real accounts. Mercado Pago with the production credentials turned on, Melhor Envio at `melhorenvio.com.br` with a balance, and Resend with `romantize.com` verified. The test ones do not work there.

## 2. The production environment

1. In the Coolify project `Romantize`, environment `production`, create the database, and restore the last backup of beta into it. It brings the panel's data, the photos and the team. Never point production at the database of beta.
2. Create the two applications as on beta (see "Publishing" in [development.md](development.md)). The site gets `API_URL`. It must **not** get `SITE_ENV`. The API gets `DATABASE_URL`, `SITE_URL=https://romantize.com` and a new `AUTH_SECRET`. Never copy the one of beta.
3. **Owner**: paste in the API the variables in the table "The store" in [development.md](development.md), with the production values. Leave `STORE_MODE` out. The integration has its own variables, in "Superbaileys" there: new secrets, never the ones of beta, and only when both sides are ready.
4. A new `AUTH_SECRET` does not open the second step kept with the old one, so take each person out and invite them again: `node apps/api/src/staff.main.ts remove <email>`, then `invite <email>`. The link opens at `romantize.com`, so it only works after step 3.3.
5. `node apps/api/src/forget-test-orders.main.ts` says how many test orders, sales and contacts came along. With `--erase`, it erases them. Restart the API.
6. Schedule a daily backup of the production database, kept for 14 days as `/privacidade` says, make one, and see it succeed. **Owner**: a storage account outside the server, to send the copies to. A backup on the same server is lost with it. The opening waits for both.
7. Monitor `https://romantize.com/api/health` from outside, with a warning to the owner.

## 3. Moving the domain

1. Copy the Christmas contacts (see "Copying the Natal contacts" in [development.md](development.md)).
2. Check on production, before the move, that `/natal-2026/belem/`, `/natal-2026/grande-alegria/` and `/natal-2026/tesouros/` answer. They are printed in QR codes.
3. **Owner's go-ahead**: point `romantize.com` and `www` to the server. On Cloudflare the records must be **DNS only** (grey cloud). Behind its proxy every visitor would share a few addresses, and the limits by address would lock out customers.
4. Copy the contacts again, open the three Christmas pages on a phone, and invite the team.

## 4. Opening

1. At Mercado Pago, send the notices of orders to `https://romantize.com/api/webhooks/mercado-pago`, and at Melhor Envio, those of labels to `https://romantize.com/api/webhooks/melhor-envio`.
2. In the API's container, run `node apps/api/src/check-store.main.ts`. It changes nothing, tells whose accounts the credentials are, and ends with an error while something is missing. Read the notes too: it cannot tell every test credential from a real one.
3. **Owner's go-ahead**: set `STORE_MODE=live` and restart the API. The log says "the store is on, and charges for real", or what is missing.
4. **Owner**: buy one candle with a real Pix. See **the money in the Mercado Pago account**, the email, the order in the panel and the label. Compare the carriers and prices that the site offers with those of Melhor Envio. Then cancel it in the panel and see the money come back. Do the same with a card.
5. Only then tell people that the store is open.

Repeat step 4.4 with a Pix after any change of the Mercado Pago credentials.

## Stopping

To stop selling, empty "Prazo de preparo" in "Envio" in the panel. Nothing new can be bought at once, and every order goes on: its page, emails, label, refund. Never change `STORE_MODE` for that. If someone does, the orders that exist are still served, but nothing says why the store stopped except the log.

## What has to be renewed

The Melhor Envio token ends, after 30 days or later, depending on how it was made. The store sends an email to its own address 7 days before. A new one goes in `MELHOR_ENVIO_TOKEN`, with a restart.

## Restoring a backup

Tried on 2026-12-22 with the beta database: a backup of that day was restored into a temporary database, its 31 tables were equal to the original by count and content, and the application read the catalog from it. To repeat it, create a new Postgres in Coolify of the same version, import the backup's file into it, compare, and delete it. Never import over a database in use.
