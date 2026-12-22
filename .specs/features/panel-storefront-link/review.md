verified_sha: e02218c77fa61c664f9c81149591b0352696ab0e
fix_pass_sha: 62f72195a6f863943f7e16a524d015e3d43c57d5

# Review: link the new site to the team panel

**Verdict:** does what was asked, with two defects to fix. One silently drops a photo when a product is saved during an upload. The other shows the wrong candles for a new collection named "Natal".

Checked with the built site and an in-memory API (ports 6177 and 6178), at 1280 px and 390 px, plus a reading of the code. `npm test` (174 tests) and `npm run typecheck` pass. Not run here: `npm run lint`, `npm run build`, `npm run e2e`. The 10-minute limit on the kept answer and the 2400 × 1350 banner size were read in the code, not observed. The upgrade of a database already filled in was checked by reading the migrations and running the existing migration test, not on a copy of the beta data.

## Findings

1. **A photo that finishes uploading while the product is being saved disappears, and the page says "Tudo salvo."** (criterion 20)
   - Cause: "Salvar" stays enabled during an upload, and the answer of the save replaces the whole draft (`start` in `apps/web/app/features/admin/product-page.tsx`). A photo that arrived after the save was sent is dropped. The window is the duration of the save request, so it is short, but "Mais fotos" with several files makes it reachable.
   - Probe: product "Calma", taken off the site, two files picked under "Mais fotos", "Salvar" pressed after the first arrived. Playwright delayed the second upload by 1.5 s and the save's answer by 2.5 s. Returned: 2 photos on the page before the answer, 1 after it, "Tudo salvo." and no message about the second file.
   - By reading only: `PhotoField` uploads have the same pattern, in the product page and in `record-form.tsx` (collections and banners).

2. **A new collection named "Natal" gets the filter of the old one.** (criteria 2 and 5)
   - Cause: `olderValues` in `apps/web/app/features/listing/listing.ts` always turns `colecao=natal` into `natal-2026`, but `createCollection` can still give the address `natal` to a new collection.
   - Probe: renamed "Natal" to "Natal 2026", created "Natal" (address `/colecoes/natal`), moved "Clara Manhã" to it, then ticked "Natal" in the filters of `/velas`. Returned: the button said "Ver 3 velas" and `/velas?colecao=natal` listed Grande Alegria, Tesouros and Belém. Expected: Clara Manhã alone. `/colecoes/natal` itself is right.
   - Old shared links must keep working, so reserving the address `natal` when a collection is created keeps both.

No `differs` row: the plan lists no difference from a source. No clause of the quoted reply was found broken.

## Notes

- Criterion 15 says search engines get the start of the description. They get the start of the page's text, so the mood comes first when there is one.
- Leaving the product, collection or banner page during an upload, with nothing else changed, gives no warning, because the page is not yet dirty (read, not probed).
- The home's anchors changed from `/#rituais` and `/#natal` to `/#colecao-<slug>`; an old link with the anchor opens the top of the home.
- Two products moved to the same collection at the same moment could get the same position, so their order would be undefined (read, not probed).
- A collection that has only page photos shows an empty thumbnail in "Coleções e banners".

## What was seen working

- Without a session, the nine new routes tried, reads and writes, answered 401, and the collections stayed the same.
- A payload without the new fields kept description, photos, burn time and collection; a stale version answered 409; an unknown collection was refused.
- Creating, renaming and ordering collections; duplicate and empty names refused; 409 for a stale order, with the current one then shown.
- A banner conflict kept what was typed; an empty title was refused.
- "Mais fotos": a file that is not a photo named its error and the others stayed; blank descriptions refused; order and removal reached the candle page.
- Sections and collection pages without photos kept a readable brown background; phones got the upright photos.
- With the API stopped: the home and the lists answered 200 from the last answer. A site that never reached the API answered 200 on `/` and 503 on a collection.
- None of the five panel pages or four site pages opened at 390 px scrolled sideways.
