# Natal 2026 reading card

**Approved**: 2026-12-03 - user: "execute"

> Build this with **tlc-implement**. Every criterion becomes a check with a proof; nothing under
> the open questions is settled while building.

## Problem

A person who opens a Natal 2026 page from the QR code in the packaging meets the same centered poster three times, with only the background color changed. The page is a reading to accompany a lit candle. What they see first is a field of four-point sparkles, a title in Great Vibes, and the label sitting on a background of the same color as the label, so the object disappears. The owner of Romantize, on 3 December 2026, said the pages look too simple and look generated. The repository shows that shape: the same stylesheet structure in the three page folders, the font request for Great Vibes, and four inline sparkle stars plus a fifth in the divider. `docs/netlify.md` records that the site is not deployed, and the source gives no traffic number. The cost of leaving it is the first impression of the candle the person is already holding.

When this ships, that person sees the house paper, the existing label as a card with paper around it, the candle name in the house serif at chapter size, one small house flame between the verse and the meditation, and the scent as three stacked lines. The words of the reading stay the ones already on the page.

## Shape

This reuses the three page folders and the duplicated-stylesheet pattern they already have. It reuses the house paper and text colors from the institutional page and the flame path from the institutional mark. It does not add a shared stylesheet. The publish script copies each page alone, so a file outside the page folder would not travel with it.

The outcome rules live in each page's `index.html` and `styles.css`. The repository has no test runner. A file check can read the markup, the font request, the colors, and the copy. The pixel bounds are checked in a browser at 390px and at 1280px.

The pages are static documents. There is no empty account, no loading state beyond the label's alt text, and no error or signed-out state. The only control is the existing skip link.

1. A visitor request for `/natal-2026/belem/`, `/natal-2026/grande-alegria/`, or `/natal-2026/tesouros/` -> `belem/index.html` (exists), `alegria/index.html` (exists), and `tesouros/index.html` (exists) — each file is that candle's reading; the words stay, the inline sparkle markup leaves, and one flame is added between the epigraph and the meditation
2. `belem/styles.css` (exists), `alegria/styles.css` (exists), and `tesouros/styles.css` (exists) — each paints the paper, the inset label, the italic serif title, the accent, and a one-column scent legend
3. out: the rendered reading in the browser; no other page reads these files

```mermaid
flowchart TD
    R["1. request a natal route"] --> B["belem/index.html (exists)"]
    R --> A["alegria/index.html (exists)"]
    R --> T["tesouros/index.html (exists)"]
    B --> BS["2. belem/styles.css (exists)"]
    A --> AS["2. alegria/styles.css (exists)"]
    T --> TS["2. tesouros/styles.css (exists)"]
    BS --> O["3. out: rendered reading"]
    AS --> O
    TS --> O
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | Nothing. Each page stays a reading opened from the packaging QR, with no sales call to action. |
| stored data | Nothing to migrate. The pages are static files. |
| readers | The three pages themselves. No other file in the repository links to them. The institutional page does not read them. |

Data: none - the pages store nothing, and this change adds no record.

## Surface

None - nothing consumed outside. The three routes stay as they are. Their signature does not change.

## Landing

None - the edit is markup and CSS on three static pages, and restoring those files reverts it. No schema, no new dependency, no route change, and no new publish behavior.

## Criteria

### S1: Bedside card (P1)

The three readings show the house paper, the label as a card, the candle name in the house serif, one flame, and a stacked scent legend, with the current words intact.

**Acceptance Criteria**

1. The Belém, Grande Alegria, and Tesouros pages SHALL paint the page background `#eae2d6`, the meditation text `#473228`, and `color-scheme: light`, and each page's `theme-color` SHALL be `#eae2d6`.
2. WHEN a page is shown at a viewport width of 390px or of 1280px THEN the system SHALL show at least 20px of `#eae2d6` on the left of the label image and at least 20px on the right, and the document SHALL NOT scroll horizontally.
3. The h1 SHALL render in Cormorant Garamond italic, at a computed size of at least 40px and at most 72px when the viewport is 1280px wide, and at a computed size of at least 32px and at most 56px when the viewport is 390px wide, and the font request SHALL NOT include Great Vibes.
4. WHEN the page is read in document order THEN the system SHALL present, in this order, the mast words "Romantize" and "Coleção de Natal · 2026", the label image whose source is assets/label.jpg, the kicker "Para ler com a vela acesa", the h1, the epigraph, one flame, the meditation paragraphs, the heading "A vela", the three scent notes, the line "Vela aromática · 150g", and the footer words "Romantize" and "Coleção de Natal · 2026".
5. The HTML of each page SHALL contain zero copies of the sparkle path `M12 0l1.35 9.15L22.5 12`.
6. The Belém, Grande Alegria, and Tesouros pages SHALL contain exactly one decorative flame between the epigraph and the first meditation paragraph, with aria-hidden set to true, whose path d equals the single path d in pages/institutional/assets/favicon.svg, filled with the page accent: Belém `#962e23`, Grande Alegria `#a8573c`, Tesouros `#5d6f49`.
7. WHEN the viewport is 1280px wide THEN the system SHALL stack the three scent notes vertically, in the order "Notas de saída", "Notas de corpo", "Notas de fundo", with no two notes side by side.
8. The visitor-facing copy SHALL match the strings listed under this criterion, character for character, including the alt text of the label.
    - Belém h1: Belém
    - Belém epigraph: E tu, Belém, de modo nenhum és a menor.
    - Belém cite: Mateus 2, 6
    - Belém meditation: A estrela parou sobre uma cidade pequena. / Belém tinha estalagens cheias, uma noite comum e um lugar no chão. O menino nasce onde ainda há espaço. O espaço pode ser estreito. A visita o ocupa por inteiro. / O aroma desta vela é de mesa posta: vinho, canela, fruta escura, o doce que fica quando a ceia aquieta. Acenda. Deixe a chama baixa e firme, como a estrela quando enfim descansa sobre o telhado. / Nesta noite, a casa pode ser Belém. Um canto quieto basta. A luz aceita ficar.
    - Belém aroma: Vinho tinto
    - Belém notes: Vinho, Canela, Notas Lactônicas / Cravo, Ameixa, Morango / Benjoim, Caramelo, Fava Tonka
    - Belém alt: Etiqueta da vela Belém: presépio em silhueta e o nome em caligrafia creme, sobre vermelho.
    - Grande Alegria h1: Grande Alegria
    - Grande Alegria epigraph: Eu vos anuncio uma grande alegria.
    - Grande Alegria cite: Lucas 2, 10
    - Grande Alegria meditation: A notícia chegou de noite, a quem estava acordado no campo. / Pastores, o rebanho, o céu aberto. A grande alegria do Natal entrou pelo escuro: uma casa, uma estrela, uma igreja pequena no alto da vila. A luz visita o que já estava ali — a rua, a janela, a mesa posta. / Acenda a vela. Laranja e canela caminham juntos. O cítrico abre a sala; a canela permanece, quente, depois que a primeira impressão passa. Deixe o aroma ir até o fundo do cômodo. / A frase cabe nesta chama. Grande alegria. Foi anunciada para todo o povo e, nesta noite, encontra quem ficou na sala, com a vela acesa.
    - Grande Alegria aroma: Laranja & Canela
    - Grande Alegria notes: Limão, Bergamota, Laranja / Eucalipto, Rosa, Gengibre, Canela / Cravo
    - Grande Alegria alt: Etiqueta da vela Grande Alegria: sinos, folhagens e estrelas, com o nome em caligrafia vermelha sobre creme.
    - Tesouros h1: Tesouros
    - Tesouros epigraph: Abrindo os seus tesouros, ofertaram-lhe dádivas.
    - Tesouros cite: Mateus 2, 11
    - Tesouros meditation: Havia uma estrada longa, e havia o que cabia nas mãos. / Os magos seguiram a estrela com ouro, incenso e mirra. Noite após noite, o tesouro deixou de ser reserva. Diante da criança, virou oferta. Ajoelharam numa casa pequena e deixaram ali o que tinham de mais raro. / Cedro e mirra guardam essa travessia: a madeira que dura, a resina que se dá por inteiro. Acenda a vela e acompanhe o aroma como quem acompanha uma estrada no escuro — uma linha só, sem atalho. / Veja, em silêncio, o que você traz. O que é de fato seu. O que pode ser colocado diante do menino. Chegar já é o começo do presente.
    - Tesouros aroma: Cedro & Mirra
    - Tesouros notes: Notas cítricas, mirra / Incenso / Âmbar, cedro
    - Tesouros alt: Etiqueta da vela Tesouros: árvore de Natal, presentes e o nome em caligrafia creme, sobre verde.
    - Shared: Para ler com a vela acesa / A vela / Aroma / Pirâmide olfativa / Notas de saída / Notas de corpo / Notas de fundo / Vela aromática · 150g / Romantize / Coleção de Natal · 2026 / Ir para o conteúdo
9. WHEN the visitor activates "Ir para o conteúdo" THEN the system SHALL move focus to the element with id `conteudo`.
10. IF the label image does not load THEN the system SHALL still show that page's alt text from criterion 8.
11. The route lines SHALL remain `# route: /natal-2026/belem/`, `# route: /natal-2026/grande-alegria/`, and `# route: /natal-2026/tesouros/`.
12. The change SHALL NOT modify any file under `pages/institutional/`, and SHALL NOT add, remove, or alter any file in the three pages' `assets/` directories.

## Out of scope

| Excluded | Why |
| --- | --- |
| Redrawing the label artwork, including the sparkles inside the image and the English line "RED WINE" on Belém | The round uses the artwork already in `assets/label.jpg`. The page copy already says "Vinho tinto". |
| Generated images and photographs of the candles | The owner's round uses only what the pages already have. |
| Favicon artwork | The tab icon is outside this round. The sparkle path may remain in `assets/favicon.svg`. |
| The institutional page | It is a different page with a different job. |
| A shared stylesheet or a change to `scripts/publish-site.sh` | Each page is published alone, and the three pages already keep their own styles. |
| Deploy, DNS, and a check of the public URL | Not requested. `docs/netlify.md` still lists those as pending. |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Round | Paper `#eae2d6`, label inset as a card, Cormorant italic title, scent as a stacked legend, inline sparkles removed, one house flame, no new asset, copy unchanged | The owner said "vai nessa" on 3 December 2026 to that round | y |
| Grande Alegria accent | `#a8573c`, the house terracotta | The confirmed direction named the three threads vermelho, terracota, verde. Belém uses its label field `#962e23`. Tesouros uses its label field `#5d6f49`. Grande Alegria's label script is `#b81818`, which is red, not terracotta. The thread uses the house terracotta so the middle candle matches the word in the direction. | n |
| Title size | At 1280px, h1 is 40px to 72px. At 390px, h1 is 32px to 56px. | "Chapter size" needs a bound a check can settle. The current poster size goes to 6.5rem. | n |
| Label inset | At least 20px of paper on each side of the label at 390px and at 1280px | "A card with margin" needs a bound. The layout inside that bound is the builder's. | n |
| Check widths | 390px and 1280px | No capture came with the request. The project checks a phone width and a desktop width. | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- Owner direction of 3 December 2026, the bedside-card round confirmed with "vai nessa" — binding — paper, label card, Cormorant title, stacked scent legend, sparkles removed, one flame, no new asset, copy kept
- No design document. Discovery declined: the change reverts in an afternoon, the blast radius is the three reading pages, and the owner had already agreed.
