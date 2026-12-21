verified_sha: 0612cbdc00d6f50b56439273338a147d64ca9a39
fix_pass_sha: 6ccc6903812ce1563a1d90918325f3ff6d6aea92

# Review: new storefront

**Verdict: fix, then ship.** The four kinds of page, the WhatsApp orders, the prices, the 200/404/503 answers and the Natal readings do what the request and the plan ask. Five small behavior problems were confirmed. The captures match except for the `differs` rows below, mostly a few pixels of spacing. Nothing loses money or data.

How it was checked: built site on ports 4175/4173 with the in-memory database, driven in Chromium. For states the data does not have, a second copy of the site read a throwaway proxy API in `/tmp/rev`, with its clock moved 11 minutes for the "over 10 minutes" case. Each capture's HTML was rendered at its own size with the repository's fonts and measured against the running page. The repository's own test, lint and e2e commands were not run.

## Findings

### Behavior

1. **"Limpar" leaves filters ticked that were not applied yet** (criterion 17). `filter-panel.tsx`: the form restarts only when the address changes, and here it does not.
   - Probe: `/velas`, open Filtros, tick one scent (button: "Ver 1 vela"), use Limpar, open Filtros again.
   - Returned: address still `/velas`; 1 box still ticked; button still "Ver 1 vela". Expected none ticked and "Ver 6 velas". With filters already applied, Limpar works.
2. **On a phone, a candle address that answers 404 has no WhatsApp button** (criterion 31). `candle.css` hides `.whatsapp-corner` on every answer of that route, but the order button that replaces it exists only when there is a candle.
   - Probe: 390 x 812, `/velas/nao-existe`. Returned: 404, button in the HTML but not visible, no order bar. `/colecoes/nao` shows it. By the same rule the 503 answer of a candle hides it too, when the number is known.
3. **The title of `/colecoes/pequenos-rituais` falls under 4.5:1** (criterion 28). At 1440 px, 16% of the pixels behind its letters are below 4.5:1; minimum 3.73, median 5.88. It passes the usual 3:1 for large text, but the criterion makes no such exception. On the home, 2 to 4% of the pixels behind three texts of the first photo are also just under (minimum 4.27).
4. **Filtering an open list never refreshes its prices** (Must never, row 2). `same-list.ts` stops every new read while the address path is the same, with no age limit.
   - Probe: `/velas`, apply a filter, record requests. Returned: address changed, 0 requests. A tab left open for an hour therefore filters and sorts by hour-old prices. The plan does say filters change in place, so the author may accept this; if so, the Must never row should say it.
5. **A collection page obeys `colecao`, which its surface excludes** (Surface, `/colecoes/:slug`: "the same, without `colecao`").
   - Probe: `/colecoes/natal-2026?colecao=pequenos-rituais`. Returned: 200 and "Nenhuma vela com esses filtros", though the panel has no such group. The clear button does recover.

### Capture rows that differ, not approved by the plan

- **Related candle price**: capture `R$ 65`; running `R$ 50 – R$ 65`. The only one that changes what is said.
- **List, vertical position**: tabs 19 px lower (117 against 98), so photos start at 166, not 147. Tools 4 px lower.
- **List and related cards**: price 2 px closer to the name.
- **Home copy**: subtitle 8 px higher, link 4 px higher, index 6 px higher.
- **Home index**: gaps slightly wider, so names sit up to 7 px off.
- **Candle**: text to links row 8 px further; links to "Combina com" about 4 px further.
- **Candle, second photo**: cropped to 4:5 (588 px high); capture shows it whole at 3:4 (627 px).
- **Order button text**: `#ffffff`; capture `#f7f3ee`.

## Capture inventories

Positions are x, y in px. "Approved" means listed in the plan's differences or required by a criterion; not counted.

### home-doc.jpg, 1440 x 900, first photo

| Drawn | Result | Running screen |
| --- | --- | --- |
| Menu icon, 23 x 15, three 1 px lines, white | same | 1 px to the right |
| Wordmark, 111 x 34, white | same | 1 px to the right |
| "Pesquisar" with line | approved | absent |
| "Entrar", "Ajuda", "Sacola (0)" | approved | "Todas as velas", 13 px, same right edge 1416 |
| Header transparent, 64 px | same | |
| Photo, full window, darkened | same | same picture |
| Title, 44 px, weight 300, centered | same | y 302 against 304 |
| Subtitle, 17 px, centered | differs | y 372 against 380 |
| "Ver a coleção", 13 px, underlined | differs | y 422 against 426 |
| Index: four names, 16 px, first bold, others 300 | same | |
| Index height on screen | differs | y 810 against 816 |
| Index spacing | differs | names at 442, 626, 712, 872 against 449, 632, 713, 868 |
| WhatsApp button, white, 1 px `#d0c6bc`, radius 10, 36 px high | same | 93 px wide against 91 |
| Fits in the window: one photo | same | |

### list-doc.jpg, 1440 wide

| Drawn | Result | Running screen |
| --- | --- | --- |
| Menu icon, wordmark in terracotta, white header | same | |
| "Pesquisar", "Entrar", "Ajuda", "Sacola (0)" | approved | "Todas as velas" |
| "Vista 1 2 3", 3 underlined, 12 px, weight 500 | same | x up to 5 px left |
| Bar after the views | same | drawn as a line |
| "Filtros", "Ordenar", right edge 1408 | same | same x |
| Tools row height on screen | differs | y 75 against 71 |
| Tabs "Ver tudo" underlined, "Pequenos Rituais", "Natal", 14 px, centered | same | same x |
| Tabs height on screen | differs | y 117 against 98 |
| Four columns, 341 x 426, 4 px between, edges at 32 | same | |
| Top of the photos | differs | y 166 against 147 |
| Photos of Doce Entardecer, Calma, Clara Manhã | same | |
| Fourth card Belém | approved | Grande Alegria, in the catalog's order |
| Natal candle whole on `#f4efe8`, 62% wide | same | |
| Names, 14 px capitals | same | 6 px under the photo, as drawn |
| Prices, 14 px, weight 500, `R$ 50 – R$ 65`, `R$ 70` | same | |
| Name to price | differs | 21 px against 23 |
| WhatsApp button | same | |
| Fits in the window: one row and its prices | approved | also the top of the second row, for six candles |

### produto-doc.jpg, 1440 wide

| Drawn | Result | Running screen |
| --- | --- | --- |
| Wordmark, white header, menu | same | |
| "Pesquisar", "Entrar", "Ajuda", "Sacola (0)" | approved | "Todas as velas" |
| First photo, 470 x 588 at 242, 64 | same | |
| Second photo, 10 px below | differs | 588 px high, cropped, against 627 |
| Buying column, 430 px at 768 | same | |
| "Calma", 27 px, weight 600 | same | |
| "Lavanda Francesa", 15 px, `#6f5b52` | same | 1 px higher |
| "R$ 65", 19 px, weight 600 | same | 2 px higher |
| Pills 100 g and 170 g, 31 px, chosen in `#eae2d6` | same | same boxes |
| "Adicionar", then "Perguntar no WhatsApp" | approved | "Pedir no WhatsApp", filled, 46 px at y 265 |
| Filled button's text color | differs | `#ffffff` against `#f7f3ee` |
| Text, 15 px, two lines, `#6f5b52` | same | higher, as one button is gone |
| Three links with bars, 12 px | same | |
| "Envio e troca" | approved | "Envio" |
| Text to links | differs | 21 px against 15, measured between text boxes |
| "Combina com", 14 px, weight 600 | differs, spacing only | 53 px below the links against 49 |
| Three cards, 138 x 173, 8 px between | same | |
| Third card "Doce 100 g" | approved | Grande Alegria |
| Prices of related candles | differs | `R$ 50 – R$ 65` against `R$ 65` |
| Name to price | differs | 21 px against 23 |
| WhatsApp button | same | |

### produto-doc.jpg, 390 x 812

| Drawn | Result | Running screen |
| --- | --- | --- |
| No header | approved | header of 56 px, criterion 2; everything below moves down 56 |
| Photo, 390 x 455 | same | |
| No photo count | approved | "1 / 2" pill, as the photos slide sideways here |
| Name, 20 px; scent, 15 px; price, 19 px; edge 16 | same | same spacing |
| Pills | same | |
| Two buttons, 358 wide | approved | one, "Pedir no WhatsApp", 358 x 46 |
| Filled button's text color | differs | `#ffffff` against `#f7f3ee` |
| Text, 15 px, two lines | same | |
| Links row inside the first window | approved | just below it, pushed by the header |

## Request and replies

- "menos as páginas e URLs de natal": kept. Commit `b8d6dfb` was built in the scratch directory and compared: the HTML of the three readings, scripts aside, is identical, with the same stylesheets.
- "site completo seguindo o design system" and "multi-página": home, list, collections and candle pages exist, each with its own address. The remaining pages are out of scope in the plan.
- "cores da minha marca", "google fonts": Palanquin with Hind's digits, brand colors on white.
- "anote os placeholders em (/docs/dev/banners-todo.md)": all 12 placeholder files have their row.
- "carrinho depois e checkout": nothing pretends to sell; WhatsApp is the only order.
- "Aprovado o estilo!": followed, except for the `differs` rows.

Also confirmed: sizes change price, photo and message; orders, ties and accents; views 2/3/4 and 1/2; back button; menu closes by Escape, button and outside click with focus returned; 200/404/503 with the API never up, down, and down for over 10 minutes; number kept; empty collection answers 200; no page from 320 to 1920 px scrolls sideways, and no control tested on a phone is under 44 px.

## Notes

- The 404 answers of candles and collections name `/velas` as canonical; harmless, but no canonical would be cleaner.
- A candle's 404 and 503 answers use a share image on romantize.com instead of `SITE_URL`: `siteMeta` is called there without `origin`.
- A published candle with no scent would have the title "Vela X,  · Romantize"; read in the code, not probed.
- `banners-todo.md` asks for 2400 x 1350 photos and the pages declare 1920 x 1080: same proportion, no effect on layout.
- "Como acender" is general care awaiting Renato's review, noted in the code and in criterion 22; tell him in the hand-off.
- On a phone the WhatsApp button can cover a card's price until the visitor scrolls; the plan asks for it there.
- With JavaScript off, Filtros, Menu and the three candle links do nothing; the plan only requires the address to work.
- At the end of the home, the "Nossa história" title passes beside the transparent header.
