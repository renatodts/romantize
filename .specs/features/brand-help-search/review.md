verified_sha: 0c1baefc5daabd1e553d92f6cd8eff8c164126e0
fix_pass_sha: 5f2b4d1f8aa643f8574447fc00db06f8ccfd3924

# Review: brand, help and policy pages, search and cookie choice

**Verdict: fix one small thing, then ship.** The seven pages, the search and the cookie choice do what the request, the approved document and the plan ask. One behavior problem was confirmed: the fixed header covers what a link or the keyboard brings to the top. Nothing measures a visitor who refused or did not answer, and the Natal readings keep their behavior. One capture row differs, by 3 px, and it is older than this work.

How it was checked: the built site on 4273 with the in-memory API on 4275, driven in Chromium with a stand-in for the Google tag. A second copy of the site had no API. A third read a throwaway proxy that filled in the company data and emptied the WhatsApp number and one scent. The desktop and phone captures' own HTML was rendered at its size with the repository's fonts and measured against the running page. The repository's test, lint and e2e commands were not run.

## Findings

### Behavior

1. **The fixed header covers what a link or the keyboard brings to the top of the window** (criteria 17 and 21). `site.css` sets `scroll-padding-bottom` for the notice, but no `scroll-padding-top` for the header (56 px on a phone, 64 px on a computer).
   - Probe, link: from `/velas`, use "Saiba mais" in the notice, at 390 x 700, 1440 x 900 and 640 x 320. Returned: `/privacidade#cookies`, with "Medição de visitas e cookies" at y 0 to 23, under the header in all three. The visitor lands in the middle of the paragraph, with no title.
   - Probe, keyboard, reduced motion, 40 presses each way: at 390 px, going back with Shift+Tab, "Aceitar" and "Recusar" on `/privacidade` and "Como faço um pedido?" on `/ajuda` get the focus entirely under the header. At 1440 px, "Recusar" and "Aceitar" on `/privacidade` do too, in both directions. At 640 x 320, most links of `/ajuda` do.
   - The missing top padding is older than this work, but the anchor link and the choice buttons are new.

### Capture rows that differ

- **Candle page, text under the order button**: two lines take 45 px (box height); the capture has 41. On a phone, the same. Older than this work.

## Capture inventories

Positions are x, y in px. "Approved" means listed in this plan's or `new-storefront`'s differences, or required by a criterion; not counted. Up to 2 px is `same`, with the value given. The visitor had already answered the cookie question; the notice itself is criterion 17 and no capture draws it.

### home-doc.jpg, 1440 x 900 (drawn at 1920 x 1200)

| Drawn | Result | Running screen |
| --- | --- | --- |
| Menu icon, three thin white lines | same | 1 px to the right |
| Wordmark, 111 x 34 at 69, 15, white | same | x 70 |
| "Pesquisar", 14 px capitals, white, at 634, 17 | same | |
| Line under it, 190 px, 1 px, white | same | |
| "Entrar" | approved | absent |
| "Ajuda", 13 px, white, y 20 | same | |
| "Ajuda", horizontal place | approved | x 1378, at the right edge 1416, since the bag is absent |
| "Sacola (0)" | approved | absent; "Todas as velas" at x 1255, left of "Ajuda" |
| 22 px between the header's links | same | |
| Header transparent, 64 px | same | |
| Photo in the full window, darkened | same | same picture, a little darker, for contrast |
| "Pequenos Rituais", 44 px, weight 300, at 526, 304 | same | |
| Subtitle, 17 px, at 597, 380 | same | |
| "Ver a coleção", 13 px, underlined, at 672, 426 | same | |
| Index: four names, 16 px, first one bold, at 449, 632, 713 and 868, y 816 | same | |
| WhatsApp button, white, 1 px `#d0c6bc`, 36 px high, right edge 1416 | same | 93 px wide against 91 |
| Fits in the window: one photo | same | |

### produto-doc.jpg, 1440 x 900

| Drawn | Result | Running screen |
| --- | --- | --- |
| Menu icon and wordmark (cut at the left of the image) | same | wordmark 1 px to the right |
| White header, 64 px, no line under it | same | |
| "Pesquisar", 14 px, `#473228`, at 634, 17, with its 190 px line | same | |
| "Entrar" | approved | absent |
| "Ajuda", 13 px, `#473228` | same | x 1378 against 1289, approved with the bag's absence |
| "Sacola (0)" (outside the image, in its HTML) | approved | absent; "Todas as velas" instead |
| First photo, 470 x 588 at 242, 64 | same | |
| Second photo, 470 x 627, 10 px below | same | |
| "Calma", 27 px, weight 600, at 768, 93 | same | |
| "Lavanda Francesa", 15 px, `#6f5b52` | same | 1 px higher |
| "R$ 65", 19 px, weight 600 | same | 2 px higher |
| Pills, 31 px high, 12 px apart, chosen in `#eae2d6` | same | |
| "Adicionar" and "Perguntar no WhatsApp" | approved | one filled button, "Pedir no WhatsApp", 430 x 46, `#f7f3ee` on `#473228` |
| Text, 15 px, `#6f5b52`, two lines | same | higher, as one button is gone |
| Height of those two lines | differs | 45 px against 41 |
| "Detalhes da vela", "Como acender", 12 px, thin bars between | same | |
| "Envio e troca" | approved | "Envio" |
| Text to links; links to "Combina com" | same | 15 px and 27 px, as drawn |
| "Combina com", 14 px, weight 600 | same | |
| Three cards, 138 x 173, 8 px apart | same | |
| Names, 14 px capitals; prices, 14 px, weight 500, 23 px below | same | |
| "Doce Entardecer" and "Clara Manhã", `R$ 65` | same | |
| "Doce 100 g", `R$ 50` | approved | Grande Alegria, `R$ 70` |
| WhatsApp button (outside the image, in its HTML) | same | 93 px wide against 91 |

### produto-doc.jpg, phone part, 390 x 812

| Drawn | Result | Running screen |
| --- | --- | --- |
| No header | approved | header of 56 px, now with the search icon (criterion 12); the rest moves down 56 |
| Photo, 390 x 455 | same | |
| No photo count | approved | "1 / 2" pill |
| Name 20 px, scent 15 px, price 19 px, at x 16 | same | within 1 px |
| Pills | same | |
| Two buttons, 358 wide | approved | one, 358 x 46 |
| Text, 15 px, two lines | differs | 45 px high against 41; the same row as above |
| Links row at the bottom | approved | at y 802, pushed by the header |

## Request, replies and the approved document

- "nossa história, como acender, dúvidas, envio e trocas, políticas e busca": all there, each at its own address, 200 with and without the API. The search answers 503 without it.
- "menos as páginas e URLs de natal": no file of the readings changed. `/natal-2026/belem/` asks for the tag once, with no notice; after a refusal it does not. Google Fonts loads there, as the privacy page says.
- "Aviso de cookies com recusa em um clique": one use of "Recusar" ends it. Refusing on `/privacidade` after accepting reloaded that tab, another tab and an open reading without the tag, and left no Google cookie.
- "Busca por nome, aroma e momento": every example of criterion 13 returned what it says. Code typed in the search shows as text.
- "só anote os placeholders": the seven photos have their file and row in `banners-todo.md`.
- "Eu escrevo os textos, e você revisa": the story uses only phrases found in the first romantize.com page; what is missing is in `copy-todo.md`.
- "botões de pelo menos 44 px": no control of the new pages is smaller on a phone. No page scrolls sideways at 320, 390, 768, 800, 1024, 1440 or 1920 px. The notice covers none of the order bar, WhatsApp button and index at any of them, nor at 640 x 320.

## Notes

- A refusal in the notice, after a visit to a reading, leaves the reading's Google cookie until the next page opens, which erases it (seen: `_ga` still there after "Recusar", gone on `/ajuda`). Criterion 19 only speaks of refusing after accepting.
- If the browser reads storage but refuses to write (full, for instance), both buttons do nothing and the notice stays; nothing is measured.
- After an answer in the notice, the keyboard focus goes back to the start of the page.
- Refusing in another tab reloads an open reading and would lose a half-filled contact form; the plan asks for the reload.
- Company data that ends in a period gets two on `/privacidade` and `/termos` (seen: "SC.."); "Ltda." alone would do the same.
- "aroma de lavanda", "natal 2026" and "banho ao fim do dia" find nothing, because "aroma", "2026" and "ao" are not ignored; the criterion does not name them.
- "de" alone finds all the candles, like "velas".
- The 60-character cut can split an emoji in two, and React then logs a text mismatch; the page still works.
- Without a WhatsApp number, `/ajuda`, `/envio-e-trocas` and `/privacidade` still tell the visitor to write on WhatsApp, beside an Instagram link.
- `/nossa-historia` and `/como-acender` wait for the owner in `copy-todo.md` but carry no mark on the page. Criterion 9 asks it of three pages only, while the first Must never row says "marked on the page".
- The answer about wax melting only in the middle, on `/ajuda`, is general care too and is not in `copy-todo.md`.
- Coming back with the browser's Back to a page kept in memory was read in the code, not seen: this Chromium run did not test it.
- On `/velas`, "1", "2" and "Natal" are 36 to 42 px wide on a phone; older than this work.
