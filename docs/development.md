# Development

The repository is an npm workspace. It needs Node 22.18 or later.

| Folder | What it is |
| --- | --- |
| `apps/web` | The site: React with React Router. The Natal readings are rendered to HTML at build time, the home on each visit, and React takes over in the browser |
| `apps/api` | The API: Hono. Node runs its TypeScript directly, without a build |
| `packages/core` | Types and constants that the site and the API share |

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm run dev` | Starts the site at `http://localhost:5173` |
| `npm run dev:api` | Starts the API at `http://localhost:3001`. The site's development server forwards `/api` to it |
| `npm run lint` | Checks the code and the CSS for mistakes, with Biome. The rules are in `biome.json`. The shadcn/ui components in `apps/web/app/features/admin/ui` are copied from the library and are left out |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit and API tests |
| `npm run build` | Builds the site |
| `npm run e2e` | Tests the built site in a browser. Run the build first |
| `docker compose up --build` | Runs the site, the API, and a database together at `http://localhost:8080` |

The browser tests need Chromium once: `npx playwright install chromium`.

Import `test` from `e2e/test.ts` in every browser test. It blocks the Google tag, so tests do not count as visits.

## Checks on GitHub

`.github/workflows/ci.yml` runs them:

| When | What runs |
| --- | --- |
| Every pull request, whatever branch it targets | Lint, types, unit and API tests, and the site's build |
| A push to `main`, before publishing | The same, then the browser tests and the containers. If any of them fails, nothing is published |

The browser tests and the containers do not run on a pull request, because they cost more. Before merging, run `npm run e2e`, and `docker compose up --build` if a Dockerfile or `compose.yaml` changed, so that a failure does not reach `main`.

### The runners

Every job runs on GitHub's machines (`ubuntu-latest`), each in a new one. The repository is public, so GitHub charges nothing for them, and anyone can read the code, the pull requests and the logs of every job: never print there a secret or a customer's data. When GitHub refuses a job within seconds, before its first step, look at the payment and the spending limit in the account's [billing settings](https://github.com/settings/billing).

A pull request from a fork gets no secrets. One from a branch of this repository that changes the workflow itself can ask for them, so give write access to nobody who should not have them.

### The runners on the owner's PC

**Never connect these while the repository is public:** a stranger's pull request could run code on the PC. `install.sh` refuses to.

From 2026-12-22 to 2026-12-24 the jobs ran on the owner's other PC, `home-server` over SSH, in two runners that served only this repository. They were taken out of GitHub before the repository became public. Their containers may still be on the PC: `remove.sh` erases them. To use the runners again, make the repository private, run `install.sh`, and set `runs-on` in `ci.yml` to `[self-hosted, <label>]`; each label is equal to the runner's name:

| Runner | Runs | Memory, at most |
| --- | --- | --- |
| `romantize-ci` | `check`, `e2e` and `containers`: the code of any pull request | 8 GB |
| `romantize-deploy` | `publish`: only what is on `main`, with the secrets of the test address | 4 GB |

They are apart so that nothing a pull request leaves in a runner is there when the secrets pass. A production deploy never runs there. `e2e` cannot install system libraries there: they are in `scripts/ci-runner/Dockerfile`, so it needs `npx playwright install chromium` without `--with-deps`.

| Job | Docker | Services | Browser | Architecture |
| --- | --- | --- | --- | --- |
| `check` | no | none: each test file starts its own in-process database (PGlite) | no | any |
| `e2e` | no | the sites and APIs that Playwright starts, on ports 4173 to 4180 | Chromium | any |
| `containers` | yes, with Compose | Postgres and Caddy, on port 8080 | no | any |
| `publish` | yes | `ghcr.io` and Coolify, with secrets | no | x64, like the server that runs the images |

Each runner is a container of the PC's Docker, with a second Docker beside it for the jobs. The files are in `scripts/ci-runner`, and the copy that runs is in `/opt/romantize-runners` on the PC.

- A job is an ordinary user without `sudo`. What it needs from the system is added to `scripts/ci-runner/Dockerfile`. When Playwright changes version, change it there too.
- No container is privileged, mounts a folder of the PC, or reaches the PC's Docker. The second Docker runs without root, but needs seccomp and AppArmor off, so this is weaker than a virtual machine.
- Rules on the PC let the runners reach the internet only: not the PC, the house's network, or Tailscale. A job cannot change them.

| To | Run | Where |
| --- | --- | --- |
| Create the runners, repair them, or apply a change in `scripts/ci-runner` | `scripts/ci-runner/install.sh` | a computer with your `gh` login and SSH to the PC |
| Turn them off. Jobs wait | `sudo systemctl stop romantize-runners` | the PC |
| Turn them on | `sudo systemctl start romantize-runners` | the PC |
| See whether GitHub reaches them | `gh api repos/renatodts/romantize/actions/runners --jq '.runners[] \| [.name, .status]'` | anywhere |
| Remove them for good, from GitHub and from the PC | `scripts/ci-runner/remove.sh` | a computer with your `gh` login and SSH to the PC |

`stop` lasts until the PC restarts. To keep them off, use `sudo systemctl disable --now romantize-runners`. `install.sh` restarts them, so a job that is running fails. If a runner stays offline with the PC on, or after somebody stopped the PC's Docker, run `sudo systemctl restart romantize-runners`.

When the PC sleeps or is off, the runners are offline:

- A job that has not started waits, and GitHub cancels it after 24 hours. A job that was running fails: run it again.
- After sleep, the runners connect again by themselves.
- The runners start with the PC, without anyone signing in. But its disk is encrypted, so somebody has to type the disk's password first.
- GitHub forgets a runner that stays offline for 14 days. Run `install.sh` again.

Each runner does one job at a time, so `e2e` and `containers` run one after the other. Before each job and after it, a hook removes the containers, volumes and logins that the last one left, and the images and build cache older than a week.

## API

Every route is under `/api`. Errors are `{ "error": { "code": "not_found" } }`, except `/api/natal-contact`, which keeps the answer the readings already expect: `{ "ok": false }`.

The routes of a later stage are placeholders. They answer 501 and have no logic.

The API reads `DATABASE_URL`. `/api/health` and the site's `X-Version` header name the commit that is running. Without a database, `/api/health` still answers, and saving a contact answers 500. The home reads `GET /api/catalog` through the site's `API_URL` on each visit. If the API is down, it shows the last products it read for up to ten minutes, and then no products; its `X-Catalog` header says `fresh`, `kept` or `none`. Database changes are the SQL files in `apps/api/migrations`, applied in name order. The API applies the ones a database does not have yet when it starts, before it answers, and stops if one fails. While a new version starts, the old one still runs on the changed database, so a migration only adds: remove a column in a later change, once nothing reads it.

## The team panel

The panel is at `/admin` and uses `/api/admin` and `/api/auth`. Its rules live in `apps/api/src/admin` (what can be saved) and `apps/api/src/staff` (who may enter).

| Variable | Where | What it is |
| --- | --- | --- |
| `SITE_URL` | API and site | The one address where the panel opens. It must start with `https`, except on `localhost` |
| `AUTH_SECRET` | API | At least 32 random characters. Changing it signs everyone out and breaks every second step |
| `API_URL` | site | The API as the site's server reaches it. The site does not start without it |

Without `SITE_URL` or `AUTH_SECRET`, only the panel is off: it answers 503, and the log says why.

Nobody can sign up. This command, run in the API's container, prints a link that works once, for 48 hours:

```
node apps/api/src/staff.main.ts invite <email>
```

The person chooses a password and connects an authenticator app. Run it again for someone who lost the phone or the password: the old access ends when the new link is used. `remove <email>` ends someone's access at once. `change-email <email> <new email>` gives an account another email and keeps its id, password, second step and sessions; open links of both emails end. Use it instead of a new invitation, which would make a second account, also for someone who left and comes back with another email. Never invite another person with the email of someone who left: they would get that account's id, and its sales in superbaileys. Whoever has the link can enter, so the person who will use it should be the one to run the command.

A save sends the `version` it read, and is refused when someone else saved in between. An optional field that a save does not carry keeps what is stored, because a panel page opened before an update does not know the new fields.

Uploaded photos are stored in the database, already reduced (1600 px on the longer side, or 2400 px for a banner) and without metadata, so a copy of the database is a copy of everything the team typed.

To open the panel on your computer, start a Postgres, then run the API with `DATABASE_URL`, `SITE_URL=http://localhost:5173` and `AUTH_SECRET`, and `npm run dev`.

## The store

On beta the store works in test: nothing is charged, the stock does not go down, and emails go only to the store and the team. It can also charge for real, which nothing turns on yet: see "The store that charges". Its rules live in `apps/api/src/store`. The purchase pages are in `apps/web/app/features/store`.

| Variable (API) | What it is |
| --- | --- |
| `STORE_MODE` | `test` turns the store on in test. `live` turns on the one that charges. Without it nothing is for sale |
| `MERCADO_PAGO_TOKEN` | In test, the access token of a Mercado Pago **test** account. The token of a real account is not used there and the Pix stays simulated. When the account cannot be read, no Pix is made until it can. The log says which |
| `MERCADO_PAGO_WEBHOOK_SECRET` | Checks the notices sent to `/api/webhooks/mercado-pago`. Without it they are refused, and the payment is found out by asking |
| `MERCADO_PAGO_PUBLIC_KEY` | The public key of the same test account. It opens the card form in the browser and is not a secret. Without it, only Pix is offered with that account |
| `MELHOR_ENVIO_TOKEN` | In test, the token of a Melhor Envio **sandbox** account. Its real address has other accounts and tokens. The team gets an email 7 days before the token ends |
| `MELHOR_ENVIO_WEBHOOK_SECRET` | Optional. The secret of the Melhor Envio application, which signs the notices sent to `/api/webhooks/melhor-envio`. Without it they are refused, and each parcel is asked about every 30 minutes |
| `RESEND_KEY`, `EMAIL_FROM` | Sends the emails. Without a domain verified at Resend, it delivers only to the owner of the account, from `onboarding@resend.dev` |

In test, each service whose variable is missing is simulated: two made-up shipping options, labels that are posted after 2 minutes and delivered after 4, a Pix that pays itself after 30 seconds, a card whose answer is chosen on the page, and emails that are recorded in `outbox_emails` and not sent. The log names what is simulated when the API starts. The address of a CEP always comes from ViaCEP.

"Adicionar" appears on a candle when the panel has the company data, the origin CEP and the preparation time, and that size has its weight, measures, price and stock. "Início" in the panel lists what is missing.

A candle whose "Controlar estoque" is off in the panel (`products.tracks_stock`) sells in every size without a count, up to the limit of one purchase. Its orders write nothing in the stock. The last count stays stored, can still be corrected in "Estoque", and is valid again when the control is turned on. `freeUnits`, in `sale.ts`, is the one rule of how many units are left: the catalog, the purchase and the payment all read it.

The bag holds nothing. An order holds its units for an hour, and an open Pix or a card being checked keeps them. The price and shipping are always worked out again by the API, and an order whose total changed is refused. An order opens only with its key, which is in its address after the `#`, so it never reaches a server log. Keep it out of logs, emails to others and analytics.

One visitor holds no more units of a size than one purchase may have: the ones that wait for payment in all the orders of their address, of the last hour, are counted together (`visitors.ts`). The address stays in memory only. Someone who holds up to 10 units and never pays looks like any other customer, so there the team cancels the order in the panel, which frees the units at once.

Pickup is offered when it is switched on in the panel. Its order has no address and no shipping cost.

Money follows these rules, in `payments.ts`, `cards.ts`, `cancel.ts` and `refunds.ts`:

- Only what the gateway answers when it is asked changes a payment. A notice only says when to ask.
- An order has one open payment at a time. A Pix is ended at the gateway before a card is charged.
- A card is charged once. When the answer is lost, the payment is looked up by its reference, and never sent again.
- A payment is always read, canceled and returned by the gateway that made it, simulated ones included.
- Money that arrives for an order that is over, or already paid, goes back by itself. So does the money of a canceled order: a row in `refunds` is retried until the gateway says it is done, and the team gets an email after a day.
- A customer cancels alone only an order that was not paid. A paid one is asked for, on its page, by email or by WhatsApp, until the end of the 7th day after the delivery, in São Paulo, as article 49 of the consumer code gives. Asking on the page moves no money: the order is still paid and shows as "Em cancelamento" (`withdrawal_asked_at` without `withdrawal_closed_at`), the customer and the team get an email, and the money goes back when the team cancels the order.
- The team cancels a paid order at any stage, within the 180 days in which Mercado Pago returns money. The panel sends the stage it showed, and an order that moved since is refused.
- When canceling, the team chooses who pays the delivery and, once the order left, the way back. What the customer pays is taken from the order's total: `refundOf`, in `packages/core`, is the one rule, for the dialog and for the API, which refuses an amount other than the one that was shown. With nothing taken, all of the payment goes back, with the interest of the installments. Mercado Pago does not say what it does with the interest of a part, so nobody chooses about it.
- `refunds.cents` is the part to return, and null is all of the payment. A part can be returned twice, so a request in doubt is repeated only with the same `request_key`, and for a day. After that, or when someone else returned a part of that payment, the refund is `by_hand`: the store stops asking, tells the team, and waits for "Já devolvi no Mercado Pago" in the panel.
- A paid order that its customer asked to cancel is "Em cancelamento" (`gaveUp`, in `orders.ts`). The team also records there a request that came by email or WhatsApp, with the day of the message, which must be within the legal period.
- Canceling returns to the stock only what the order took from it, and nothing once a parcel left. A refund made at Mercado Pago itself cancels the order and leaves the stock for the team to count.

The team follows every purchase in `/admin/pedidos`: a board, a list with everything, and a dialog over them with its own address, `/admin/pedidos/<number>` for an order and `/admin/pedidos/venda/<id>` for a sale. Those addresses are in emails.

- A won sale and the order that comes from it are one card: the sale, until its order is made.
- The column of a card is computed (`columnOf`, in `team-orders.ts`) and never stored, so it cannot disagree with the dates that the emails, the customer's page and the CRM read. So are the deadline, what has a problem and what waits for the team, which is the number in the menu.
- `board.ts` answers the board and the list. `progress.ts`, `labels.ts`, `cancel.ts` and `sales.ts` move things, each with its own rules, whatever the page offers.
- In the site, `card-words.ts` says from the facts of a card what its line, its main button and each move are. No component decides that.
- A card is dragged with a mouse or a pen (`use-drag.ts`). Letting it go does what "Mover para…" does: only starting a preparation, or taking it back, happens at once, and offers "Desfazer". Anything else opens its step.
- A message to a customer (`messages.ts`, `writing.ts`) starts from a text that fits the purchase. `messageKind`, in `packages/core`, says which one, for the page and for the API, which refuses any other with `not_now`. By email the store sends it, to the address of the purchase only, and gives it up after 10 minutes, or once what it asks for was done. By WhatsApp it is recorded, and only then opens there: the store cannot know whether it was sent, so the page offers "Não enviei".
- Where the CRM sends (`crm-messages.ts`, `Store.crm`), one touch is enough, and the ordinary WhatsApp is offered only for one that did not leave. The store asks outside any transaction, because superbaileys reads the store before it answers. An answer changes a message only if it is worth more than what is known: `outcomes`.
- While nobody knows if the last message left, no other goes, by any way (`message_unsure`). After 16 minutes, someone who looked at the conversation says so and names it, with `despite`.
- Where the CRM takes sales (`sale-requests.ts`, `Store.crmSales`), "Novo pedido", "Editar venda" and "O cliente desistiu" ask it, and nothing is a sale before its answer or its `sale.won`: both end the request of their `requestId`, once. A purchase that it did not confirm is a card of `requests`, apart from `cards`, and its id is never exchanged for another while it may exist there.
- What the team knows of who buys and the CRM does not get, CPF and address, is in `won_sales.buyer`. While the CRM has somebody else in the sale it is held, and neither the link nor an order uses it (`sureOf`, in `buyers.ts`), until the team says who it is.
- `purchase_messages` keeps what went, by which way, to where and by whom, and not the text. One by the CRM keeps what was asked, text and link, only until its end is known.
- When a sale changes in the CRM after it was paid, "Já conferi" keeps what was looked at (`won_sales.checked_terms`), and the card asks again only for something else. superbaileys still hears `changed_after_order`.
- After a customer asks to cancel, nothing is prepared, labelled or sent until someone decides: `asked_to_cancel`. A parcel that had already left is recorded with `despite`.
- On screen and in the emails to the team, superbaileys is "CRM".

`orders.status` says only how the payment is. Where a paid order is, its `stage`, comes from its dates. The invoice is issued elsewhere, and the order keeps only whether it was.

A parcel is a row of `shipments`, sent by hand or with a label (`labels.ts`, `parcels.ts`, `carrier-labels.ts`):

- An order has one live parcel. A label goes on being it until the carrier confirms that it was canceled.
- Only a person pays for a label, with the price that was on the page. The label's id is saved before it is paid, so a lost answer never pays twice. The job finishes, follows and cancels labels, and never pays.
- A label is refused for an order that is not of the store's kind, test or real, and a simulated one is never for a real order.
- What the carrier answers moves the order and writes the emails, unless someone already said by hand how it was sent.
- The CPF is on the order's page in the panel, and never in the board, the list, the history or an email.

### The store that charges

`STORE_MODE=live` is set only by the owner's decision, with the steps in [opening.md](opening.md). It sells when it is at `https://romantize.com`, has every variable of the table above except `MELHOR_ENVIO_WEBHOOK_SECRET`, has `AUTH_SECRET`, and its database has no test order. With anything missing it **sells nothing new and goes on serving the orders it has**; the log names what is missing when the API starts.

- It never simulates. What has no credential fails and is tried again, and its emails wait.
- A database with a real order always brings up this store, whatever `STORE_MODE` says, so that a wrong setting never hides the order of someone who paid. Away from `romantize.com` it uses no credential, so a copy of the database elsewhere acts on nothing.
- A Mercado Pago token of a test account, or of an account that cannot be read, makes no payment, and neither does a Pix of the sandbox. A public key that begins with `TEST-` counts as missing. Some test credentials cannot be told from real ones: only a real purchase, with the money seen in the account, proves them.
- To stop selling for a while, empty the preparation time in "Envio" in the panel. Do not change `STORE_MODE`.
- An order of the other kind gets no payment and no label. `orders.test` never changes.

### Superbaileys

superbaileys is the owner's CRM. Contacts and won sales come from it, and orders go to it. The messages, fields, answers and retries are the contract in [integration.md](integration.md): both sides change together. The code is in `apps/api/src/integration`, and what a sale is, in `store/sales.ts`.

| Variable (API) | What it is |
| --- | --- |
| `INTEGRATION_RECEIVE_SECRET` | `whsec_` and base64. Checks what superbaileys sends. Without it nothing is accepted |
| `INTEGRATION_READ_KEY` | At least 24 characters. superbaileys shows it to read products, orders, sales and the team. Without it nothing is shown |
| `INTEGRATION_URL`, `INTEGRATION_SEND_SECRET` | Where the orders and the notice of a change in the team go, in `https`, and what signs them. A store in test without them records each order as simulated, and says nothing of the team |
| `INTEGRATION_MESSAGES` | `on` makes the WhatsApp messages of the team leave by superbaileys, and shows where its conversations are. It needs the two above. Anything else is off, and the panel opens WhatsApp in another tab. Turn it on only once superbaileys takes `message.requested`, and restart the API |
| `INTEGRATION_SALES` | `on` makes "Novo pedido", "Editar venda" and "O cliente desistiu" ask superbaileys for each sale. It needs `INTEGRATION_URL` and `INTEGRATION_SEND_SECRET`, and does not depend on `INTEGRATION_MESSAGES`. Anything else is off, and the panel only follows the sales that come. Turn it on only once superbaileys takes `sale.requested` and `sale.loss_requested`, and restart the API |
| `INTEGRATION_FEED_URL`, `INTEGRATION_FEED_KEY` | Where the store reads again what changed in superbaileys, every 10 minutes, and the key it shows |

- Each pair works without the others. A value that is wrong is left off and the log says which. A store that charges sends and reads nothing away from `romantize.com`.
- The store never sends back a contact or a sale, so nothing goes round in circles.
- A sale is not an order: it becomes one when somebody completes it at `/venda/<id>#<key>`. The key is a secret like the one of an order.
- Money received without the site is a payment `outside`. No gateway knows it, and a person returns it.
- Erasing an account with a confirmed email empties its contacts and its sales that nobody ordered or paid: `forgetPerson`. A later message does not bring them back.

## Safety headers and limits

`apps/web/server/app.ts` writes them. No page can be shown inside another site. Browsers remember for a year that the address is encrypted, without its subdomains, which have other uses. `/checkout` and `/pedidos` run only this site's scripts, plus Mercado Pago's on the page of an order, so a new outside script does not work there unless it is allowed on purpose.

The API limits requests by the address that the proxy in front of it adds to `X-Forwarded-For` (`store/limits.ts`). A second proxy in front, such as Cloudflare's, would make all visitors look like a few.

## Customer accounts

An account is optional: buying never needs one. Its rules live in `apps/api/src/account`, and its pages in `apps/web/app/features/account`. It is on when the panel's variables and `STORE_MODE` are set; otherwise its routes answer 503.

- Customers and the team never mix: other tables, another cookie, another secret derived from `AUTH_SECRET`.
- An order made while signed in is tied to the account, and must have its email. Orders made without it show there by their email, only once a link sent to that email was opened inside the account. Never list an order by an email that is not confirmed: anyone can sign up with someone else's.
- A new password made by the emailed link confirms the email too. If it was not confirmed before, what the account had is erased, because someone else may have made it.
- Only hashes of passwords and links are stored. The text of an account email is erased from `outbox_emails` once it is done.
- At most 5 account emails a day are written for one address, and 50 in all, so that nobody uses up the quota that the emails of orders need.
- Erasing an account keeps its orders. Data of the customer kept in a new table must go with the account: reference `customers` with `ON DELETE CASCADE`, and erase it in `forgetStranger` too.

## Publishing

A push to `main` that passes the checks is published to the **test address**, https://beta.romantize.com, by the `publish` job in `.github/workflows/ci.yml`:

1. The job builds both images, on the runner, and pushes them to `ghcr.io/renatodts/romantize-web` and `romantize-api`, tagged with the commit and `main`. The server never builds: its disk is shared with another project.
2. The job asks Coolify to deploy, with the `DEVOPS_TOKEN` repository secret, and passes only when the site and the API both answer with that commit and the home shows the products.

On Coolify, the project is `Romantize` and the environment is `teste`: `romantize-web-teste` (port 3000), `romantize-api-teste` (port 3001, on `/api`, with the path prefix kept), and `romantize-db-teste`. Keep the health check of both applications on, set in Coolify itself. Without it, Coolify replaces a working version with one that does not start. The server downloads the private images with its own login to `ghcr.io`.

`SITE_ENV=test` on the site keeps the test address out of search engines and blocks the Google tag. Never set it on the real site.

`romantize.com` is still served by Netlify, from the version at commit `eaa6e6c`, disconnected from this repository since 2026-12-21. That version keeps its own contact function and database. Do not deploy to production, change DNS, or touch the Netlify site unless the project owner asked for it.

## Copying the Natal contacts

`node apps/api/src/copy-natal-contacts.main.ts` copies the contacts from the Netlify database (`SOURCE_DATABASE_URL`) to a database the API has prepared (`DATABASE_URL`). Run it before the domain moves, and again after, for the contacts that arrived meanwhile. It never writes to the source, copies each contact once even if it was deleted later, refuses swapped databases, and prints counts only.
