# Natal 2026 reading card checks

Build: none - the repository has no package manifest, type check, or lint
Run natal: `node scripts/check-natal-reading.mjs`
Plan: `.specs/features/natal-2026-reading/plan.md`

12 checks in 1 slice · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Bedside card

**C1** - Belém paints `#962e23` with cream text, Grande Alegria paints `#f1eee7` with `#4a342c` text, and Tesouros paints `#5d6f49` with cream text. Each `theme-color` matches that field (AC 1)
Proof: run natal | ok C1 fields #962e23 #f1eee7 #5d6f49

**C2** - At 390px and at 1280px the label image keeps at least 20px of the page field on each side and the document does not scroll horizontally (AC 2)
Proof: run natal | ok C2 390px 1280px inset 20px no-horizontal-scroll

**C3** - The h1 renders in Cormorant Garamond italic, 40px to 72px at 1280px and 32px to 56px at 390px, and the font request does not include Great Vibes (AC 3)
Proof: run natal | ok C3 Cormorant Garamond italic 1280px 40-72 390px 32-56 no-Great-Vibes

**C4** - Document order is mast, label, kicker, h1, epigraph, flame, meditation, "A vela", the three notes, the weight line, and the footer (AC 4)
Proof: run natal | ok C4 document-order mast label kicker h1 epigraph flame meditation scent footer

**C5** - Each page's HTML contains zero copies of the sparkle path `M12 0l1.35 9.15L22.5 12` (AC 5)
Proof: run natal | ok C5 sparkle-path count 0

**C6** - Each page has exactly one flame between the epigraph and the first meditation paragraph, aria-hidden true, the institutional mark path, filled `#fffaf3`, `#a8573c`, and `#fffaf3` (AC 6)
Proof: run natal | ok C6 flame 1 aria-hidden true fills #fffaf3 #a8573c #fffaf3

**C7** - At 1280px the three scent notes stack vertically in the order Notas de saída, Notas de corpo, Notas de fundo (AC 7)
Proof: run natal | ok C7 notes stacked at 1280px

**C8** - Visitor-facing copy matches the plan's strings, character for character, including each label alt (AC 8)
Proof: run natal | ok C8 copy character-for-character

**C9** - Activating "Ir para o conteúdo" moves focus to the element with id `conteudo` (AC 9)
Proof: run natal | ok C9 skip-link focus conteudo

**C10** - When the label image fails to load, the page still shows that page's alt text (AC 10)
Proof: run natal | ok C10 broken-image alt shown

**C11** - The route lines remain `# route: /natal-2026/belem/`, `# route: /natal-2026/grande-alegria/`, and `# route: /natal-2026/tesouros/` (AC 11)
Proof: run natal | ok C11 routes /natal-2026/belem/ /natal-2026/grande-alegria/ /natal-2026/tesouros/

**C12** - No file under `pages/institutional/` changes, and no file in the three `assets/` directories is added, removed, or altered (AC 12)
Proof: run natal | ok C12 institutional unchanged assets unchanged

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| readings (3) | Belém C1 · Grande Alegria C1 · Tesouros C1 | - |
| viewports (2) | 390px C2 · 1280px C2 | - |
| accents (3) | `#962e23` C6 · `#a8573c` C6 · `#5d6f49` C6 | - |
| route lines (3) | `/natal-2026/belem/` C11 · `/natal-2026/grande-alegria/` C11 · `/natal-2026/tesouros/` C11 | - |

## Swept

- validation: C2, C3, C8
- failure modes: C10
- idempotency: n/a - a static document has no submit that a second request could repeat
- authorization: n/a - the three pages are public and the plan names no signed-in caller
- concurrency: n/a - nothing is written, so two visitors cannot race
- data lifecycle: n/a - the pages store nothing a visitor entered
- dependency failure: C3
- state transitions: n/a - the page does not move through states
- observability: n/a - the plan requires no log, metric, or trace

## Handoff

- **Settled mid-build:** none
- **Dispatched:** Verifier at 51cc258 returned
- **Boundary:** C1-C12 proved by `node scripts/check-natal-reading.mjs` at d2e3734
- **Abandoned:** none
- **Walked:** Opened Belém, Grande Alegria, and Tesouros from their page files at 1280px and 390px. Each shows the straw paper, the label as a card, the candle name in Cormorant italic, the house flame between the verse and the meditation, and the scent notes in one column. The proof activates "Ir para o conteúdo" and checks focus lands on `conteudo`. A visitor reaches a page from the QR route in that page's netlify.toml.
