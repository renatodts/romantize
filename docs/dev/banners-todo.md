# Pending images

Images the project owner will provide for the new site. Until each one arrives, its place shows a placeholder.

The list comes from the discovery document, [Novo site Romantize: descoberta](https://claude.ai/artifact/Tcpe8Rpy7kGt8xwY6qhTMZ), approved by the owner on 2026-12-21. The placeholders are made from the photos the site already had, darkened where text sits on top, and live in `apps/web/public/assets/placeholders/`.

The owner made the photos marked `done` with an image AI and sent them on 2026-12-22. They live in `apps/web/public/assets/banners/` (the starting photos of the panel) and `apps/web/public/assets/brand/`. The two places left on `/nossa-historia` and the candle pages wait for real photos.

## How to keep this list

- The photos of the home, the collections and the candles are sent in the panel: `/admin`, in "Coleções e banners" and in each product. The panel marks the ones that are still placeholders with "Foto provisória", so it is right when this list is late.
- When a page gets a placeholder, set its row to `placeholder` and name the placeholder file in it.
- When the final image is in the site, set the row to `done`.
- A new placeholder without a row here is a mistake.

Status: `planned` (the place does not exist yet), `placeholder` (the page shows a placeholder), `done`.

## Banners

Text sits on top of these. Keep the center of the photo calm and dark enough for white text. Send two versions, because phones crop differently.

| Place | Desktop | Phone | Photo idea | Status |
| --- | --- | --- | --- | --- |
| `/`, section Pequenos Rituais | 2400 × 1350 | 1080 × 1920 | One lit candle at dusk, fabric and wood around it | done |
| `/`, section Natal | 2400 × 1350 | 1080 × 1920 | The three Natal candles on a set table | done |
| `/`, section Todas as velas | 2400 × 1350 | 1080 × 1920 | The six candles together | done |
| `/`, section Nossa história | 2400 × 1350 | 1080 × 1920 | Hands pouring the wax | done |
| `/colecoes/pequenos-rituais` | 2400 × 1000 | 1080 × 1350 | The three Pequenos Rituais candles in low light, on dark wood | done |
| `/colecoes/natal-2026` | 2400 × 1000 | 1080 × 1350 | The three Natal candles, close, on a wine background | done |

## Brand and help pages

One version for desktop and phone.

| Place | Size | Photo idea | Status |
| --- | --- | --- | --- |
| `/nossa-historia`, opening | 1600 × 2000 | Who makes the candles, at work | placeholder: `historia-abertura.jpg` |
| `/nossa-historia`, making | 1600 × 2000 | Wax, wicks and scents on the bench | done |
| `/nossa-historia`, Florianópolis | 1600 × 2000 | The studio or the city | placeholder: `historia-florianopolis.jpg` |
| `/como-acender`, first burn | 1200 × 1500 | Wax melted up to the edge of the glass | done |
| `/como-acender`, wick | 1200 × 1500 | Trimming the wick | done |
| `/como-acender`, putting it out | 1200 × 1500 | The candle just put out, with a last thread of smoke | done |
| `/como-acender`, reusing the glass | 1200 × 1500 | The empty glass with another use | done |

## Candle pages

Three more photos for each candle, 1600 × 2000: the candle lit, a close view of the label or the wax, and the candle in a room. The current photos stay as the first ones.

| Candle | Address | Status |
| --- | --- | --- |
| Doce Entardecer | `/velas/doce-entardecer` | planned |
| Calma | `/velas/calma` | planned |
| Clara Manhã | `/velas/clara-manha` | planned |
| Grande Alegria | `/velas/grande-alegria` | planned |
| Tesouros | `/velas/tesouros` | planned |
| Belém | `/velas/belem` | planned |

All sizes are in pixels. The pages under `/natal-2026/` keep their current images.
