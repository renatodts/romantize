verified_sha: 52c078061e568ee36647e9873f79955ea7f0ef77

# Review: pending images

**Verdict: the work does what this step asks, with one low-severity contradiction to fix.** The commit adds only `docs/dev/banners-todo.md`, at the path requested. The discovery document exists and covers the request: Zara Home analysis, brand colors, Google font, multiple pages, untouched QR pages, cart and checkout later, and the parallel work with the panel. No site code changed.

Checked: the full diff, the request sentence by sentence, `AGENTS.md`, `docs/pages.md`, `docs/development.md`, `.specs/STATE.md`, and the text and site map of the discovery document. Every address in the file is in the map or follows its `/velas/<candle>` pattern. Image counts (4, 2, 3, 4, 18) and sizes match the document. The six candle names match `products.ts`. The file is in English, as `AGENTS.md` requires.

Not checked: the claims about zarahome.com and the font comparison were not reproduced. Lint, tests and build were not run: `node_modules` is not installed, and the change is one Markdown file.

## Findings

1. **Low: one banner's photo idea contradicts the rule above it.** The Banners section says white text sits on every photo and asks for a center "dark enough for white text". The `/colecoes/pequenos-rituais` row asks for "The three Pequenos Rituais candles, unlit, in daylight". Following the row invites a light photo, the problem the discovery document says it will not copy ("textos sobre fotos claras, difíceis de ler").
   Probe: compared the section's rule with each of its six rows, and with the discovery document; only this row conflicts. Fix: ask for a dark background or shade in that row.

## Notes

- Each candle has one row and one status for three photos, so a partial delivery cannot be recorded, and the rule to name the placeholder file has to fit three names in one cell.
- `planned` is defined as "the page does not exist yet", but `/` already exists; "the place does not exist yet" would be accurate.
- `/como-acender`, putting it out, shows the lid over the flame: the Doce Entardecer and Clara Manhã photos show wooden lids, so confirm with the owner that this is safe advice before asking for the photo.
- New candle photos are 4:5, while the current ones are 3:4 (1050 × 1400) and about 676 × 720 for Natal; the gallery will have to crop or fit them.
- Nothing in `docs/pages.md` or `AGENTS.md` points to this file, so the rule that every placeholder needs a row is easy to miss when the pages are built.
- Whether frontend skills were used cannot be seen from the repository.
