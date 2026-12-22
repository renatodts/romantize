verified_sha: 3c6958153f90ff9d5be3382d333e7bdde2f45bc4

**Verdict:** the work does what the request asks. All 17 supplied images are on the site, unaltered, in the right place, shape and size, and the text over them can be read. One problem is confirmed: during the update, every large photo is broken while only one of the two applications is new.

## Findings

### 1. Medium: while the update runs, every large photo of the home and the collections is a 404

`apps/api/migrations/20261222230000_replace_placeholder_banners.sql` rewrites paths that the running old site has no files for, and the same commit deletes the placeholder files that the old API still names. So neither order of the two deployments is safe. `docs/development.md` says "While a new version starts, the old one still runs on the changed database, so a migration only adds". CI asks Coolify to deploy both applications in one call and does not order them. The window lasts until both are new. It stays open if only one deployment succeeds, or if the site alone is rolled back.

Probe: built commit d272053 in a scratch directory and paired it with the current version. Requested every large photo named by `/` and `/colecoes/pequenos-rituais`.

| Pair | Photos named | Returned |
| --- | --- | --- |
| Old site, new API and database | 12 under `/assets/banners/` | 404 for all 12 |
| New site, old API and database | 12 under `/assets/placeholders/` | 404 for all 12 |

`X-Catalog` was `fresh` in both. The home at 1440x810 showed the plain brown background with a broken-image icon in the corner. Its text stayed readable and nothing is lost. The 404 is sent with `no-store` (read in the code), so it ends once both are new.

Ways out: publish the new files first, keeping the placeholders, and change the rows in a later publish. Or accept the short gap knowingly, since this publishes only to the test address. Keeping the old files alone fixes only the second pair.

## Notes

- Images: all 17 files have the same checksum as the supplied ones, each under the right name. The browser loaded the wide shape at 1440x810 and the tall one at 390x844.
- Migration: ran it on a database with a photo path standing for one the team set and an emptied place. It changed exactly the 12 seeded rows, with the right sizes, and kept both of those and all the candle photos. Real uploads have no `path`, so the `WHERE` cannot match them.
- Migration: if the team reused a placeholder in another place, that place changes too, which is what the panel's "Foto provisória" mark implies.
- Contrast, desktop home, Natal: the thin white links at the bottom cross the light tablecloth at a median of 4.8 to 5.2, with the lightest 5% of the background at 4.1 to 4.7 (3.3 at the worst pixel with the cookie notice open). Readable, but around the usual 4.5 minimum; the new darkening applies only to phones.
- Contrast elsewhere: titles, subtitles and links in the photos have a median of 14 or more; only the "IS" of "RITUAIS" touches the lit glass on the desktop home (4.3 at the worst pixel, large text).
- Phone home, Natal and Todas as velas: the bottom links cross the candle labels, more so with the cookie notice open. They can be read (5% level 7.5 or more), but the label lettering shows behind them.
- `/nossa-historia`: `historia-feitio.jpg` is 1600x2000 and its tag still says 1080x1350. The proportion is the same, so nothing shifts.
- `/nossa-historia`: the opening and Florianópolis photos are still placeholders. No image was supplied for them, and `banners-todo.md` says so.
- `docs/dev/banners-todo.md` still says that the panel marks what is a placeholder; that is right for the panel, but the two left on `/nossa-historia` are not in the panel.
- Weight: `historia-feitio.jpg` is 803 kB and the wide home photos are 389 to 483 kB, against 24 to 205 kB before. Those after the first screen load lazily.
- Not checked: other screen sizes, the real test address, and a real Coolify deployment.

## Fix pass

Done, no code changes. Finding 1 is accepted: this publishes only to the test address, where the gap lasts the seconds between the two deployments, nothing is lost, and the text stays readable. If only one deployment succeeds, publish again. Before the same kind of change on the real site, publish the files first and the rows after.
