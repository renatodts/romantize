verified_sha: 3c7b37f94138e17b187465cbf27d441cf4557b0d
fix_pass_sha: b824ca1a30bfe5de98a8ae12f0e91e2e9d95911d

# Review: team panel

**Verdict: not ready to publish. Three findings: one in the site's address guard, one operational step not done, one small gap in the error state.** The rest of what I checked does what the request and the plan ask. That covers the login in two steps, prices, stock, photos, the version checks, the change log, and the home, which is unchanged with the seeded data.

There are no captures, so there are no capture tables. All probes ran on throwaway in-memory databases (ports 5200 and 5201), with scripts in `/tmp/tp-review`. The Coolify checks only read.

## Findings

1. **High - `/Admin` opens the panel's login without any of its protections (criteria 13 and 31; "Must never" rows 3 and 9).** The site's guard compares the path with a lowercase `/admin` (`isPanel` in `apps/web/server/app.ts`; the same test in `apps/web/app/root.tsx`, and `startsWith("/admin")` in `entry.client.tsx`), but the router matches addresses in any case.
   - Probe: `curl -H 'Host: outro.example' http://localhost:5201/Admin/entrar`, with `SITE_URL=http://localhost:5200`. It returned 200, title "Painel · Romantize", with the panel's stylesheet and the Google tag (`googletagmanager.com/gtm.js?id=GTM-5RGXKTBG`). It had no redirect, no `X-Robots-Tag`, no `Content-Security-Policy`, and a cache rule other than `no-store`. `/ADMIN` did the same. `/admin/entrar` returned the expected 307 to `SITE_URL`.
   - Effect: the password form opens at another address, can be framed, and runs beside Google's tag. The API refuses the login there with 421, but only after the browser has sent the password. On the test address the site-wide policy still blocks the tag; the redirect and the frame rule are still missing.

2. **High, operational - the test database has no backup (criterion 34; "Must never" row 12).**
   - Probe: read-only list of the backup schedules of `romantize-db-teste` on Coolify. It returned `"backups": []`.
   - Effect: what the team types would have no copy. It has to exist before anyone is invited.

3. **Low - when the API accepts the connection and never answers, the panel loads forever (criterion 30).** `call` in `apps/web/app/features/admin/api.ts` has no time limit, so neither the error nor "Tentar de novo" appears.
   - Probe: the browser's request to `/api/admin/overview` held without an answer (stubbed). After 12 seconds the page still said only "Carregando". By the code, a save would stay at "Salvando…" in the same way. A refused connection does show the error, and the retry works.

## Notes

- Release step: the Coolify applications do not have the new variables yet. The site has only `SITE_ENV` and the API only `DATABASE_URL`. Without `API_URL` the new site will not start; without `SITE_URL` and `AUTH_SECRET` the panel answers 503.
- Invoice: "veja para emitir por algum sistema (opcional no painel)" is not built. The plan leaves it to a later stage under "Out of scope", but `## Answers` does not list that reply and "Differences from the source" says "None". Renato has not read the plan, so he should be told.
- Measures accept only whole centimetres: `7,5` is refused with a clear message. The plan does not state this limit.
- Not probed: if the invitation is accepted but the automatic sign-in after it fails, trying again says "Este convite não vale mais", although the account exists and works at `/admin/entrar`.
- Not probed: a photo still uploading for a new size, while its unpublished product is saved, is dropped without a message, because the size's key changes after the save.
- Not probed: if the session ends while someone edits, "Continuar editando" leaves the message "Algo deu errado", which does not say to sign in again.
- Not probed: a malformed `SITE_URL` on the site stops every page address with an exception at start (`new URL`), not only the panel.
- Removing a size that has stock takes the count off the panel without a warning or a stock movement; the row keeps the number.
- Size names are free text, so `170g` and `170 g` in two products would both appear in the shelf's intro.

## What was checked

- Home with the seeded data against a build of 7859858: the HTML has the same text, prices, photos and WhatsApp links. Only compiled file names, preloads and the key order of the structured data differ.
- Login: before the first code, `/api/admin` answers 403. A recovery code used before the setup ends gives no access, and no session from before the setup survives it.
- Products: two sizes trade names in one save; `1.250` reads as R$ 1.250 on the home; a stale version gets 409; the only size of an unpublished product can be removed, and the product leaves the home.
- Stock: of two counts sent at once against the same number, one is saved and the other gets 409; `-1`, `1.5` and `100001` are refused; a removed size gets 404.
- Company and shipping: a CNPJ with letters is accepted; the footer and every WhatsApp link on the home follow the saved data; a stale shipping form gets 409.
- Screens: the six panel pages at 390 px and 1280 px have no sideways scroll. In the browser, a 16 MB and a 40 MB file get the size message.
- `npx vitest run`: 134 of 134 pass. The Playwright suite was not run, because it uses ports below 5200.
- Read in code only, not exercised: the 48-hour limit of the invitation, the ten-minute limit of the kept catalog, photo metadata and rotation, and the publishing workflow.
