# Customer account

**Approved**: 2026-12-22 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate of 2026-12-21, given before this plan was written; he has not read this plan. He approved the stage in the architecture document. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** none
**Review:** sent at 713c775
**Fix pass:** done - a confirmation link that does not work says so in a confirmed account too; an order is made even when its account is erased at that moment; another account that comes in at the time of paying brings its main address; the focus always reaches what went wrong in a form of the account
**Break the plan:** round 1 - critical: 1, high: 5 - a shared computer: the checkout fixes the email of the account it names, offers to buy without it, and only an order with that email joins it (8, 21); sign-up refuses the emails the login refuses (1); account emails have daily limits, by address and in total, counted where erasing an account does not reset them, and leave after those of orders (11); the pages and the email warn that a new password erases what an unconfirmed account saved, and its orders come back by the email (16); `account` and `remember` are not part of what makes a request the same (9); the renewed cookie reaches the browser (3)

## Problem

Whoever buys twice at the store types name, CPF, WhatsApp and address again, and finds an old order only by its link, in an email that may be lost. The placeholders `/api/auth/*` and `/api/account/*` do nothing for a customer. The source gives no number for the cost.

When this ships, a visitor at beta.romantize.com can create an account with email and password, buy with the data already filled in, and see all their orders in one place. Buying without an account stays exactly as it is.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| Open the team panel to a customer | customers live in their own tables, with their own cookie, login instance and derived secret; nothing in `apps/api/src/staff` reads them | 7 |
| Show someone's orders to a person who only typed their email at sign-up | an order made without an account is listed only while the account's email is confirmed; a link confirms only inside a session of that same account, so the mailbox and the password are both needed | 12, 13 |
| Leave in the account what a stranger put there with someone's email | a new password by link, on an account whose email was never confirmed, erases its addresses, data and orders' ties, and its name | 16 |
| Tell on the recovery page whether an email has an account | the same answer, always | 14 |
| Leave someone inside after the password changed | changing it, or making a new one by link, ends every other session in the same transaction | 15, 24 |
| Put an order in the account of someone else who left a computer signed in | the checkout names the account, fixes its email in the form and offers to buy without it; an order joins an account only when the page asked for it and the order's email is the session's | 8, 9, 21 |
| Send a stranger's words to someone through the store's emails | the account emails carry no name nor any other typed text | 11 |
| Keep a working link where a copy of the database shows it | only its hash is stored; the text of an account email is erased from the queue once it is done | 17 |
| Let strangers use up the emails that orders need, or flood someone | at most 5 account emails a day to one address and 50 in all, counted in the queue itself; the queue sends those of orders first | 11 |
| Make an account necessary to buy | an order without `account` follows today's path; with accounts off or out of reach the checkout works as today | 8, 22 |
| Lose an order when an account is erased | the order keeps its own copy of everything, and only its tie to the account ends (door 2) | 25 |
| Lose or change what is already saved | the migration adds tables and one nullable column | 26 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Better Auth 1.7.31 signs in, reads and ends sessions on renamed tables, with its own cookie prefix (`__Secure-romantize-account.session_token`, HttpOnly, SameSite=Lax), without a `verification` table | sandbox | throwaway script on the test database, 2026-12-22: sign-in 200, session read, sign-out left no session |
| Changing the password with `revokeOtherSessions` ends all sessions and gives a new cookie; a wrong one answers 400 `INVALID_PASSWORD` | sandbox | same script, 2026-12-22 |
| An unknown email takes a password hash too, so its time does not tell it apart | doc | read in `better-auth/dist/api/routes/sign-in.mjs`, 2026-12-22 |
| Resend sends one email per key, for 24 hours | doc | relied on since `first-test-purchase`; this plan adds two emails to the same queue. The free plan sends 100 a day ([limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits)), hence the 50 |
| `getSession` renews the session in the database, and gives the new cookie only with `returnHeaders` | sandbox | run in the break round, 2026-12-22 |
| The login refuses emails with accents, a dot at the end of the name or two together | sandbox | run in the break round, 2026-12-22 |

## Shape

This reuses the order page and its key, the email queue, the store's field rules, the request limits and the site's page shell. The rules that change an outcome run in `apps/api/src/account` and in plain modules of `apps/web/app/features/account` and `features/store`, covered by Vitest; gestures run in Playwright.

1. `/conta/criar`, `/conta/entrar` -> `POST /api/account/sign-up`, `/sign-in` -> `account/routes.ts` (new) - refuses another address or origin, limits tries
2. `account/customers.ts` (new) - writes the customer, the hashed password and the confirmation email in one transaction (doors 1, 3); `account/auth.ts` (new) is the second Better Auth instance and opens the session
3. `queueEmail` (exists) and its job (exists) send the two account emails
4. `/conta/confirmar#token`, `/conta/nova-senha#token` -> `account/links.ts` (new) - uses the link once, confirms the email or changes the password
5. `/checkout` (exists) reads `GET /api/account`, fills in the form, and asks for the tie in `POST /api/orders` -> `createOrder` (exists) ties the order (door 2), and saves the address when asked
6. `/conta` -> `GET /api/account/orders` -> `account/orders.ts` (new) lists the tied orders and, when the email is confirmed, those made with it without an account; each opens `/pedidos/<number>#<key>` (exists)

```mermaid
sequenceDiagram
    participant V as Visitor
    participant W as /conta, /checkout
    participant A as account/routes.ts, account/customers.ts, account/auth.ts, account/links.ts, account/orders.ts
    participant S as createOrder
    participant D as Postgres
    participant E as queueEmail and its job
    V->>W: 1. email and password
    W->>A: 1. sign up or sign in
    A->>D: 2. customer, session
    A->>E: 3. confirmation link
    E-->>V: 3. email
    V->>A: 4. link, inside the session
    A->>D: 4. email confirmed
    W->>S: 5. order, naming the account
    S->>D: 5. order tied, address saved
    W->>A: 6. orders
    A-->>V: 6. list, each opens /pedidos/<number>#<key>
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none: an order still opens with its key, which its owner's list now carries |
| stored data | nothing to migrate: old orders have no account, and appear by their email |
| readers | the header and the menu gain "Conta"; `/privacidade`, `/termos` and `/ajuda` tell about the account |
| shared code | `createOrder` gains the signed-in customer, and neither its request hash nor `createRequestKeys` counts `account` and `remember`; `createOrder` - caller: `store/routes.ts`; `storeRoutes` gains the accounts - caller: `app.ts`; `Catalog` gains `store.accounts` - builders by hand: `catalog-reader.test.ts`, `catalog.test.ts`, `admin.test.ts`; `sendEmails` erases the text of finished account emails and takes those of orders first; `isPanel` in `server/app.ts` and `root.tsx` gains a companion for `/conta`, which gets the same address, cache and script rules; the placeholders `/api/auth/*` (still the staff's) and `/api/account/*` leave |

```mermaid
erDiagram
    Customer ||--o{ CustomerSession : "opens"
    Customer ||--|| CustomerLogin : "enters with"
    Customer ||--o{ CustomerLink : "is sent"
    Customer ||--o{ CustomerAddress : "saves"
    Customer |o--o{ Order : "made"
```

New: Customer, CustomerSession, CustomerLogin, CustomerLink, CustomerAddress, and the relation from Order. One-way constraints: `customers.email` unique (door 1), `orders.customer_id` nullable (door 2).

```mermaid
stateDiagram-v2
    [*] --> unconfirmed : signs up
    unconfirmed --> confirmed : opens the emailed link, signed in
    unconfirmed --> confirmed : makes a new password by link, and what was saved is erased
    unconfirmed --> [*] : erased
    confirmed --> [*] : erased by its owner
```

## Surface

Every route is under `/api/account`, answers only at `SITE_URL`, and refuses a change that comes from another origin: `421 wrong_address`, `403 wrong_origin`. All are limited (`429 too_many`). With accounts off: `503 accounts_off`. "Customer" without a session gets `401 signed_out`.

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /sign-up` | `name`, `email`, `password` | nothing, and the cookie | `201`, `400 invalid`, `409 email_taken` | anyone |
| `POST /sign-in` | `email`, `password` | nothing, and the cookie | `200`, `401 wrong_login` | anyone |
| `POST /sign-out` | nothing | nothing | `200` | anyone |
| `GET /` | nothing | `name`, `email`, `confirmed`, `test`, `whatsapp`, `cpf`, `addresses[]`; `null` when nobody is signed in | `200` | anyone, about themselves |
| `PUT /` | `name`, `whatsapp`, `cpf` | the account | `200`, `400 invalid`, `401` | customer |
| `GET /orders?before=` | the last number seen | `orders[]`, `more` | `200`, `401` | customer |
| `POST /addresses`, `PUT /addresses/:id` | the seven address fields, `main` | the account | `200`, `400 invalid`, `401`, `404`, `409 too_many_addresses` | customer |
| `DELETE /addresses/:id` | nothing | the account | `200`, `401` | customer |
| `POST /password` | `current`, `password` | nothing, and a new cookie | `200`, `400 invalid`, `401`, `403 wrong_password` | customer |
| `POST /confirmation` | nothing | nothing | `200`, `401` | customer |
| `POST /confirm` | `token` | the account | `200`, `401`, `410 link_expired` | customer |
| `POST /recovery` | `email` | nothing | `200`, `400 invalid` | anyone |
| `POST /reset` | `token`, `password` | nothing, and the cookie | `200`, `400 invalid`, `410 link_expired` | anyone; without a link that works, 410 |
| `POST /delete` | `password` | nothing | `200`, `401`, `403 wrong_password` | customer |
| `POST /api/orders` | as today, plus optional `account` (boolean) and `remember` (boolean) | as today | as today, plus `409 signed_out` | anyone |
| `GET /api/catalog` | nothing | as today, plus `store.accounts` | `200` | anyone |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Customers apart from the staff | `customers` (Better Auth user columns, plus `whatsapp`, `cpf`, both `text NOT NULL DEFAULT ''`), `customer_sessions`, `customer_logins`, `customer_addresses (id uuid, customer_id, cep, street, number, complement, district, city, state, main, created_at)` with one `main` per customer | the staff's `user` table with another role - a new password by email would also be the staff's, and one slip in a role check would open the panel |
| 2. Whose order it is | `orders.customer_id text NULL REFERENCES customers ON DELETE SET NULL`; an order without it is found by `orders.email` | writing the account into old orders when the email is confirmed - later orders without an account would be missed |
| 3. Links | `customer_links (token_hash text PRIMARY KEY, customer_id, kind 'confirm' / 'reset', expires_at, created_at)`; addresses `/conta/confirmar#<token>` and `/conta/nova-senha#<token>` | Better Auth's own links - they carry the token in the address a server logs, and confirm without a session |

- Nothing else in this change is hard to reverse

## Criteria

### S1: An account, and the orders made with it (P1)

A visitor creates an account, buys signed in, and finds the order in `/conta`.

**Acceptance Criteria**

1. WHEN a visitor gives name, email and a password of 8 to 128 characters at `/conta/criar` THEN the account SHALL exist, the visitor SHALL be signed in, and `/conta` SHALL open; the password SHALL be stored only as a hash; IF the email is one the login refuses (`joão@gmail.com`, `maria.@gmail.com`) THEN 400 and no account
2. IF the email already has an account, in any mix of capital letters, THEN 409 `email_taken`, and the page SHALL offer to sign in or to make a new password
3. WHEN the email and password are right at `/conta/entrar` THEN `/conta` SHALL open, or `/checkout` when the visitor came from there; IF either is wrong THEN one same sentence SHALL say so, whichever it was; the session SHALL last 30 days after the last visit
4. WHILE nobody is signed in, `/conta` and its pages SHALL lead to `/conta/entrar`; WHEN the customer uses "Sair" THEN the session SHALL end on the server too, and `/conta/entrar` SHALL open
5. IF one address tries more than 20 passwords in 15 minutes, or creates more than 10 accounts in an hour, THEN 429, and the page SHALL say to wait
6. WHEN `/conta` opens THEN it SHALL show the orders from the newest, 20 at a time with "Ver mais", each with number, date, candles, total and status, and each SHALL open its order page; an account without orders SHALL say so and lead to `/velas`
7. IF a customer's cookie is used on `/api/admin/*` THEN 401; IF a staff cookie is used on `/api/account/orders` THEN 401; the same email SHALL be able to have both
8. WHEN an order is sent with `account: true` and the email of the session THEN it SHALL be tied to that account; WHEN it is sent without `account` THEN it SHALL be tied to none, even inside a session
9. IF an order is sent with `account: true` and the session ended, or has another email, THEN 409 `signed_out`, no order SHALL exist, and the checkout SHALL show who is signed in now and let the customer go on
   - the answer to the first try was lost, then the session ended → trying again, with or without the account and with "Guardar" marked or not, answers with the same order, as the first try made it
10. WHERE the store sells and accounts are on, the header SHALL show "Conta" on wide screens and the menu "Minha conta" on all; WHERE accounts are off, neither SHALL appear

### S2: Confirmed email, and a new password (P1)

**Acceptance Criteria**

11. WHEN an account is made THEN one email SHALL go to it with a link that works for 48 hours; `/conta` SHALL say that the email is not confirmed and let the customer ask for another; no account email SHALL carry the typed name; at most 5 account emails a day SHALL be written for one address, and 50 in all, also after the account was erased and made again; beyond that, asking for another SHALL get 429, and the recovery SHALL answer as always; order emails SHALL leave first
12. WHEN the link is opened inside the account's session THEN the email SHALL be confirmed, and the orders made with that email without an account SHALL appear in `/conta`, those made later too; before that they SHALL not
    - an order with the email of the account but tied to another account → never listed
13. IF the link is opened without a session THEN the page SHALL ask to sign in first and then confirm; IF the session is of another account, or the link is unknown, used or expired THEN 410 `link_expired`, and the page SHALL offer another; opening it again after it worked SHALL say that it is confirmed
14. WHEN an email is sent at `/conta/recuperar` THEN the answer SHALL be the same whether or not it has an account; when it has one, an email with a link for 1 hour SHALL leave
15. WHEN a new password is made by the link THEN every session of the account SHALL end, the email SHALL be confirmed, every other link SHALL stop working, and the customer SHALL be signed in; the old password SHALL not work
16. IF that account's email had never been confirmed THEN its addresses, WhatsApp and CPF SHALL be erased, its orders SHALL lose their tie (they come back by the email, now confirmed), and its name SHALL become the start of the email; `/conta`, the email and the page of the new password SHALL say beforehand that confirming avoids it
17. Only hashes of links SHALL be stored; WHEN an account email is done, sent or not, THEN its text SHALL be erased from the queue
18. WHILE the store is in test, the pages that promise an email SHALL say that emails only reach the team

### S3: Saved data and addresses, used in the purchase (P1)

**Acceptance Criteria**

19. WHEN the customer uses `/conta/dados` THEN name, WhatsApp and CPF SHALL be saved by the checkout's own rules, the last two optional
20. WHEN the customer uses `/conta/enderecos` THEN they SHALL add, change and remove addresses, up to 10, and choose the main one; the first is the main one, and removing the main one SHALL pass that to the newest left; the CEP SHALL fill in the address as in the checkout; the eleventh SHALL get 409 `too_many_addresses`; another customer's address SHALL answer 404 and stay as it is
21. WHEN a signed-in customer opens the checkout THEN it SHALL name the account, show its email as fixed, fill in the empty fields with its data, and offer the saved addresses with the main one chosen and its shipping quoted, plus "Outro endereço"; what the customer already typed SHALL stay; WHEN "Comprar sem esta conta" is used THEN what the account filled in SHALL leave the form, and the order SHALL be made without it
    - a saved address in a town with one CEP → its saved street is used, not the empty one of the CEP
22. WHILE nobody is signed in, the checkout SHALL offer to sign in and work as today; IF the account cannot be read THEN the checkout SHALL work as today
23. WHEN the customer leaves "Guardar estes dados na minha conta" marked and the order is made THEN a new address SHALL be saved once, and WhatsApp and CPF SHALL fill only what was empty; IF there are already 10 addresses THEN the order SHALL be made and nothing added; when unmarked, nothing SHALL be saved

### S4: Password, and leaving (P1)

**Acceptance Criteria**

24. WHEN the customer changes the password in `/conta/dados` THEN the current one SHALL be asked for, every other session SHALL end, and this one SHALL go on; IF the current one is wrong THEN 403 `wrong_password` and nothing SHALL change
25. WHEN the customer uses "Apagar minha conta", gives the password and confirms THEN the account, its sessions, data and addresses SHALL be gone, its orders SHALL remain and still open by their links, and the page SHALL say so before and after
26. WHEN the migration runs on a database with orders, products and staff THEN each SHALL stay as it was
27. The `/conta` pages SHALL load no outside script, SHALL not be indexed, cached or framed, SHALL open only at `SITE_URL`, however the address is written, and SHALL not load the Google tag; `/privacidade`, `/termos` and `/ajuda` SHALL describe the account
28. Every `/conta` page SHALL work at 390 and 1280 px and by keyboard, SHALL name the wrong field and focus it, and SHALL say what to do when there is no answer from the server

## Out of scope

| Excluded | Why |
| --- | --- |
| Changing the account's email | not in the approved plan; it needs its own confirmation on both addresses. A new account does it today |
| Sign in with Google or by a code | not in the approved plan |
| The bag kept in the account | the approved plan keeps it in the browser |
| An email that the password changed | not in the approved list of emails |
| Seeing customers in the panel | stage 7 |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Whether an unconfirmed account may buy and save data | yes; only the orders made without an account wait for the confirmation | user delegated (standing mandate); on the test address no email reaches a customer yet | y |
| What the sign-up page says of an email that has an account | that it has one | user delegated; the approved plan asks for silence only in the recovery | y |
| How long a session lasts | 30 days since the last visit | user delegated | y |
| What happens to orders when an account is erased | they stay, without the tie | user delegated; the store must keep its sales | y |
| The CPF in the account | optional, shown only to its owner | user delegated; the purchase asks for it each time | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q0 the architecture document, approved: "A conta é opcional. Ela guarda endereços e mostra todos os pedidos." / "O email precisa ser confirmado. Só depois disso as compras feitas sem conta com o mesmo email aparecem no histórico." / "A recuperação de senha usa um link temporário e encerra as outras sessões." / "A tela de recuperação não revela se um email tem cadastro." - criteria 1, 6, 8, 12, 14, 15, 20 to 22

## Differences from the source

None - the documents describe the account in words, without a drawing of its pages

## Sources

- [Loja Romantize: arquitetura e plano](https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH), "Conta e senhas" and "Emails", read 2026-12-22 - binding - what the account does
- [Novo site Romantize: descoberta](https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ), read 2026-12-22 - binding - the look: thin lines, white, square buttons, 44 px targets, phone first
