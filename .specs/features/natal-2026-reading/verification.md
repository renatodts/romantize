# Natal 2026 reading card verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 51cc258
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `scripts/check-natal-reading.mjs` `checkMeasure` background, meditation color, color-scheme, theme-color | no - meditation color is only the first `.meditation p` |
| C2 | `scripts/check-natal-reading.mjs` `checkMeasure` label inset and `scrollWidth` | no - horizontal scroll allows `clientWidth + 1` |
| C3 | `scripts/check-natal-reading.mjs` `checkMeasure` font family, style, size, Great Vibes | no - `fontFamily.includes("Cormorant Garamond")` does not require that face |
| C4 | `scripts/check-natal-reading.mjs` `measure` `orderOk` | no - a flame inside the epigraph still follows it |
| C5 | `scripts/check-natal-reading.mjs` `checkStatic` sparkle `includes` | no - asserts the full star path, not the named prefix |
| C6 | `scripts/check-natal-reading.mjs` `checkMeasure` flame count, aria-hidden, path, fill | no - the between-filter counts a descendant of the epigraph |
| C7 | `scripts/check-natal-reading.mjs` `checkMeasure` note order and tops at 1280 | yes |
| C8 | `scripts/check-natal-reading.mjs` `checkMeasure` visitor copy | yes |
| C9 | `scripts/check-natal-reading.mjs` `activateSkip` | yes |
| C10 | `scripts/check-natal-reading.mjs` `breakImage` | no - alt is read before the error, and the shown box is not asserted |
| C11 | `scripts/check-natal-reading.mjs` `checkStatic` first `netlify.toml` line | yes |
| C12 | `scripts/check-natal-reading.mjs` `git status --porcelain` | no - a clean worktree hides a committed edit |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| C1 passes when only the first meditation paragraph is `#473228` | `scripts/check-natal-reading.mjs:253` reads `querySelector(".meditation p")`, and `:383` compares that one color | assert every `.meditation p` on Belém, Grande Alegria, and Tesouros is `#473228` | d2e3734 |
| C2 passes when the document scrolls by 1px | `scripts/check-natal-reading.mjs:400` allows `scrollWidth <= clientWidth + 1`. Inset `>= 20` at 390 and 1280 does hold | assert `scrollWidth <= clientWidth` at both named widths | d2e3734 |
| C3 passes when Cormorant Garamond is only named, not used | `scripts/check-natal-reading.mjs:389` uses `fontFamily.includes("Cormorant Garamond")`. Computed family stays that stack if the face fails to load or is not first. Italic, the 40–72 and 32–56 bounds, and the HTML Great Vibes check do hold | assert the computed family starts with Cormorant Garamond and `document.fonts.check` for italic Cormorant Garamond is true | d2e3734 |
| C4 passes when the flame sits inside the epigraph | `scripts/check-natal-reading.mjs:223` keeps a node when the epigraph's position mask includes `FOLLOWING`. A throwaway at 51cc258 appended Belém's flame svg to the epigraph; that predicate stayed true (`epiBits` 20) | require the flame to follow the epigraph and not be contained by it | d2e3734 |
| C5 passes when the named sparkle prefix is present without the rest of the star | `scripts/check-natal-reading.mjs:10` and `:376` search for `M12 0l1.35 9.15L22.5 12l-9.15 1.35L12 24l-1.35-9.15L1.5 12l9.15-1.35z`. AC 5 names the prefix `M12 0l1.35 9.15L22.5 12` | assert each page's HTML contains zero copies of that prefix | d2e3734 |
| C6 passes when its one flame is inside the epigraph | `scripts/check-natal-reading.mjs:223` and `:412` treat that descendant as the single between-flame. The same throwaway left `flameCount` able to stay 1. aria-hidden, the favicon path, and the three fills are asserted at 1280 | use the same not-contained position test before counting the flame | d2e3734 |
| C10 passes without observing the alt after the image fails | `scripts/check-natal-reading.mjs:318` stores `alt` before `src` changes at `:329`. Later expects check that snapshot, connection, display, visibility, and `width="1994"`, not the post-error alt or a non-zero box | after the error, assert `img.alt` is that page's AC 8 alt and `clientHeight` and `clientWidth` are greater than 0 | d2e3734 |
| C12 passes when the feature commit edits protected files | `scripts/check-natal-reading.mjs:459` runs `git status --porcelain` on `pages/institutional` and the three `assets/` directories. proofs.md recorded a clean tree at 51cc258, so a change already in that commit cannot fail | assert `git diff 299bc6c HEAD` for those paths is empty | d2e3734 |

Throwaway, not committed, at 51cc258: 280px and 1600px on all three pages. Inset stayed at least 24px, `scrollWidth` equaled `clientWidth`, h1 was 36px and 64px, the three notes stayed stacked, and the flame fills stayed `#962e23`, `#a8573c`, and `#5d6f49`. Those two rules held. The position probe above is what failed.
