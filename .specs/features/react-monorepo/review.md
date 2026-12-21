verified_sha: 4405b3213cf5508d1adb9521a3ee961d31b8fd22
fix_pass_sha: 5168f6a13de12ff24c780cd22ab6e3bf1b88c2b3

# Review: React monorepo, stage 1

**Verdict: not ready. One finding, in two forms, breaks criterion 5 and the `Must never` row "A script error or an old browser hides the reading".** On browsers missing one of two APIs, all four pages show their content and then lose it when React starts: an error page in one case, an empty page in the other. The pages at `eaa6e6c` stay readable in the same conditions. Everything else checked matches the request, the quoted replies and the plan.

## Findings

### 1. An old browser, or an error outside the dialog, replaces the whole page (criterion 5, 12; `Must never` row 3)

`SilentBoundary` wraps only `ContactDialog`. React attaches to the whole document, so an error anywhere else removes the prerendered text. Two real browser gaps trigger it. Each was probed by deleting the API in Chromium before the page loads, on the production build:

| Probe | `/` and `/natal-2026/belem/`, new | Same address at `eaa6e6c` |
| --- | --- | --- |
| a. `Array.prototype.at` missing | the text is replaced by `Application Error`, `TypeError: e(...).at is not a function` and a red stack trace | full page; the dialog opens on the reading |
| b. `TextEncoderStream` missing | empty body: 0 characters, no `h1`; `TextEncoderStream is not defined`, `No stream found for single fetch decoding` | full Belém reading, 2299 characters (only Belém was run at `eaa6e6c`) |

- a. Cause: `useMatches().at(-1)` in `apps/web/app/root.tsx`, `useBodyId`. It is the only `.at(` in the client build. From memory, not checked here: `Array.prototype.at` arrived in Safari 15.4, so iPhones on iOS 15.0 to 15.3 are affected. `vite.config.ts` names `safari15` as a target ("Phones that open the QR codes today keep working"), but the target converts syntax only and adds no missing APIs.
- b. Cause: React Router's inline stream script in the HTML. From memory, not checked here: missing before Safari 14.1 and Firefox 113.
- Replacing `.at(-1)` fixes only a. Criterion 5 also says "or throws", so the page needs a rule that covers b and any other error: for example, do not start React when a needed API is missing, and keep the prerendered HTML if starting fails.
- The existing tests cover scripts blocked and `showModal` missing or throwing. Both work.

### `differs` rows

None. See the inventory below.

## Notes

- `/natal-2026/belem/index.html` answers 200 with the reading, but React then reports `No result found for routeId "routes/not-found"`, adds the error text at the foot of the page and never opens the dialog. The old page works at that address. No printed code or link uses it.
- The three Natal "Pedir no WhatsApp" links now write `!` where the old HTML wrote `%21`. The decoded message is the same.
- A reading now downloads about 115 KB of compressed JavaScript before the dialog can open, against about 2 KB. On a slow connection the dialog can appear after the visitor started reading. Not measured.
- The site's own server answers 404 to `/api/natal-contact`. The new CD must send `/api` to the API, as `compose.yaml` and `docs/development.md` say, or contacts are lost without a message.
- In this sandbox `docker compose up --build` failed inside `npm ci` ("Exit handler never called"), probably because build containers have no network here. The images were therefore not rebuilt. The containers were checked with the `romantize-web` and `romantize-api` images already on the machine; the site server, compiled file names and API `app.ts` in them match this commit.
- Not verifiable here: that Netlify is disconnected, that romantize.com is unchanged, and that the CI workflow passes on GitHub. The repository holds no Netlify build, function or publish file, and `ci.yml` publishes nothing.

## What was checked

**Request and replies**

| Clause | Result |
| --- | --- |
| "refatorar todo o projeto pra React, com componentes" | met: the four pages are React components, one `ReadingPage` for the three readings |
| "monorepo, com API no fundo (pode ser só rota placeholder por enquanto)" | met: `apps/web`, `apps/api`, `packages/core`; store routes answer 501 |
| "Não implemente lógica de ecommerce ainda" | met: no store logic, data or email; pages keep only WhatsApp links |
| "pode começar sim", to a migration "sem mudança visual" | met on current browsers; broken on old ones by finding 1 |
| "Remova o CI/CD atual da netlify ... vamos configurar um CD. novo depois" | met in the repository: Netlify files removed, no workflow deploys |
| "Aprovar e começar", with the `Must never` list | row 3 broken by finding 1; no other row found broken |

**Criteria**

| Criterion | How it was checked | Result |
| --- | --- | --- |
| 1, 2, 12 | text, computed styles, boxes and screenshots of old and new, 1280px and 390px, every state listed below | same; 0 pixels differ |
| 3, 4 | title, `meta`, icon, canonical and JSON-LD compared with the old pages; the Google tag counted, also with a stub that inserts elements before React starts | same; one tag, one request |
| 5 | each script blocked in turn on `/` and Belém, storage refused, 18 sets of APIs removed | **fails**, finding 1 |
| 6 | the six printed SVG codes decoded and opened | 200, right candle, query kept; no slash gives 301 with the query |
| 7 to 11 | old and new side by side: typing, deleting and caret in the phone field, Enter, Escape, decline, reload, Tab order; the 8-second limit by the existing test | same |
| 13 | 18 bodies and 6 methods sent to the old function (database stubbed) and to the API on a throwaway Postgres | same answers and rows; a name cut in the middle of an emoji stores a replacement character, which the stub cannot show for the old function |
| 13, 14 | API with an unreachable database | contact 500 `{"ok":false}`, health 200 |
| 15 | each placeholder address, and unknown ones | 501; unknown addresses 404 |
| 16 | search for Netlify files | none left |
| 17 | `npm ci` and build in a fresh clone; images compared with the old site | build identical; images byte for byte the same |
| 18 | dialog sent through the composed containers on a throwaway database | one row stored; image build not verified, see Notes |
| 19 | `ci.yml` read; type check and tests run | 36 unit tests and 37 browser tests pass |
| 20 | width queries of every stylesheet, source against build | same |
| 21 | headers of pages, images, compiled files, 304, 206, 301 and 404 | as specified |
| 22 | `e2e/test.ts` read; every browser test uses it | blocked |

**How states were reached:** the contact save was stubbed in the browser, never answered for `sending`. APIs were removed in the browser. The databases were throwaway containers. All scripts are in `/tmp/rv`.

## Inventory

Old page at `eaa6e6c` beside the running site. `same` means text, field value, box (within 0.1px) and every computed style match in every listed state at both widths. Colour is as computed at 1280px. Boxes are `x y width height`, rounded, in page coordinates for the page and window coordinates for the open dialog. Page elements are listed as they stand with the dialog closed, dialog elements with it open. The part of the page that fits in the window was compared by the window screenshots, also with 0 pixels different.

States: `filled` is the form typed in, `sending` is waiting for the save, `skip` is the skip link focused, `r0-100` is the first ritual set to 100 g, and so on. On the first pass two home screenshots at 1280px differed only because the browser tool scrolled to a different place before the click. Taken again from the top, all six sizes had 0 pixels different.

### Home `/`

States: top, scrolled9, scrolled8, full, r0-100, r0-170, r1-100, r1-170, r2-100, r2-170, natal, rituais, skip.

| Thing drawn | Colour / size | Box at 1280px | Box at 390px | Result |
| --- | --- | --- | --- | --- |
| `body`  | bg rgb(234, 226, 214) | 0 0 1280 4085 | 0 0 390 6848 | same |
| `a.skip` "Ir para o conteúdo" | rgb(247, 243, 238), 16.8px | 16 -64 161 46 | 16 -64 161 46 | same |
| `header.site-header`  | border 1px rgba(0, 0, 0, 0) | 0 0 1280 85 | 0 0 390 85 | same |
| `img` logo.svg | - | 32 7 73 70 | 16 13 60 58 | same |
| `a.nav-link` "Natal" | rgb(71, 50, 40), 12.48px | 982 20 52 44 | 130 20 50 44 | same |
| `a.nav-link` "Rituais" | rgb(71, 50, 40), 12.48px | 1056 20 63 44 | 193 20 60 44 | same |
| `a.cta.cta-small` "WhatsApp" | rgb(247, 243, 238), 12.48px | 1141 20 107 44 | 267 20 107 44 | same |
| `section.hero`  | bg rgb(234, 226, 214) | 0 1 1280 800 | 0 1 390 844 | same |
| `img` hero-atmosphere-wide.jpg | - | 0 1 1280 800 | 0 1 390 844 | same |
| `p.eyebrow` "Romantize Home · Florianópolis" | rgb(71, 50, 40), 11.52px | 32 141 1216 18 | 16 107 358 18 | same |
| `h1` "Não vendemos velas.Criamos pausas." | rgb(71, 50, 40), 69.12px | 32 173 1216 130 | 16 139 358 81 | same |
| `p.lede` "Cada vela Romantize é um convite para desacelerar, um rit..." | rgb(71, 50, 40), 19.2px | 32 325 544 60 | 16 235 358 76 | same |
| `a.cta` "Falar no WhatsApp" | rgb(247, 243, 238), 12.48px | 32 412 196 48 | 16 332 264 48 | same |
| `a.text-link` "Ver os rituais" | rgb(71, 50, 40), 15.2px | 250 424 84 24 | 16 396 84 44 | same |
| `section.house`  | bg rgb(71, 50, 40) | 0 801 1280 332 | 0 845 390 554 | same |
| `h2` "Feita com intenção" | rgb(247, 243, 238), 49.6px | 32 869 530 52 | 16 913 358 37 | same |
| `p` "Feitas à mão com cera 100% vegetal e essências premium, n..." | rgb(231, 217, 204), 17.28px | 32 938 530 83 | 16 967 358 111 | same |
| `p.where` "Enviamos para todo o Brasil." | rgb(247, 243, 238), 17.28px | 32 1038 530 28 | 16 1094 358 28 | same |
| `strong` "100% vegetal" | rgb(247, 243, 238), 16px | 626 932 299 26 | 16 1194 169 26 | same |
| `span` "Cera de coco e soja" | rgb(231, 217, 204), 15.2px | 626 962 299 24 | 16 1224 169 24 | same |
| `strong` "Artesanal" | rgb(247, 243, 238), 16px | 949 932 299 26 | 205 1194 169 26 | same |
| `span` "Feita à mão com cuidado" | rgb(231, 217, 204), 15.2px | 949 962 299 24 | 205 1224 169 24 | same |
| `strong` "Essências premium" | rgb(247, 243, 238), 16px | 626 1011 299 26 | 16 1276 169 26 | same |
| `span` "Aromas naturais" | rgb(231, 217, 204), 15.2px | 626 1041 299 24 | 16 1307 169 24 | same |
| `strong` "Longa duração" | rgb(247, 243, 238), 16px | 949 1011 299 26 | 205 1276 169 26 | same |
| `span` "30–40 h de queima" | rgb(231, 217, 204), 15.2px | 949 1041 299 24 | 205 1307 169 24 | same |
| `section.natal`  | bg rgb(69, 30, 38) | 0 1133 1280 1009 | 0 1399 390 2056 | same |
| `p.eyebrow` "2026" | rgb(228, 201, 164), 11.52px | 32 1209 1216 18 | 16 1475 358 18 | same |
| `h2` "Coleção deNatal" | rgb(247, 243, 238), 75.2px | 32 1242 1216 138 | 16 1508 358 79 | same |
| `p` "Três fragrâncias, em vidro de 150 g." | rgb(234, 223, 212), 16.8px | 32 1397 384 27 | 16 1604 358 27 | same |
| `img` natal-grande-alegria.webp | - | 68 1492 320 341 | 55 1699 279 297 | same |
| `h3` "Grande Alegria" | rgb(247, 243, 238), 38.4px | 117 1847 222 38 | 103 2010 185 32 | same |
| `p.scent` "Laranja e canela" | rgb(228, 201, 164), 12px | 157 1896 143 19 | 124 2053 143 19 | same |
| `p.natal-size` "150 g" | rgb(234, 223, 212), 15.2px | 210 1921 37 24 | 177 2078 37 24 | same |
| `p.price` "R$ 70" | rgb(247, 243, 238), 34.4px | 190 1964 77 34 | 157 2121 77 34 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(71, 50, 40), 12.48px | 100 2013 256 48 | 67 2170 256 48 | same |
| `svg`  | rgb(247, 243, 238), 16.8px | hidden | 103 2237 184 25 | same |
| `img` natal-tesouros.webp | - | 480 1492 320 340 | 55 2277 279 297 | same |
| `h3` "Tesouros" | rgb(247, 243, 238), 38.4px | 577 1846 127 38 | 142 2588 106 32 | same |
| `p.scent` "Cedro e mirra" | rgb(228, 201, 164), 12px | 582 1896 115 19 | 137 2631 115 19 | same |
| `p.natal-size` "150 g" | rgb(234, 223, 212), 15.2px | 622 1921 37 24 | 177 2656 37 24 | same |
| `p.price` "R$ 70" | rgb(247, 243, 238), 34.4px | 602 1963 77 34 | 157 2699 77 34 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(71, 50, 40), 12.48px | 512 2012 256 48 | 67 2748 256 48 | same |
| `svg`  | rgb(247, 243, 238), 16.8px | hidden | 103 2815 184 25 | same |
| `img` natal-belem.webp | - | 892 1492 320 341 | 55 2855 279 297 | same |
| `h3` "Belém" | rgb(247, 243, 238), 38.4px | 1007 1847 89 38 | 158 3166 74 32 | same |
| `p.scent` "Vinho tinto" | rgb(228, 201, 164), 12px | 1003 1896 98 19 | 146 3209 98 19 | same |
| `p.natal-size` "150 g" | rgb(234, 223, 212), 15.2px | 1034 1921 37 24 | 177 3234 37 24 | same |
| `p.price` "R$ 70" | rgb(247, 243, 238), 34.4px | 1014 1964 77 34 | 157 3277 77 34 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(71, 50, 40), 12.48px | 924 2013 256 48 | 67 3326 256 48 | same |
| `section.band`  | bg rgb(244, 239, 232) | 0 2142 1280 1278 | 0 3455 390 2694 | same |
| `p.eyebrow` "Coleção" | rgb(71, 50, 40), 11.52px | 32 2214 1216 18 | 16 3507 358 18 | same |
| `h2` "Pequenos Rituais" | rgb(71, 50, 40), 70.4px | 32 2247 1216 67 | 16 3540 358 43 | same |
| `p` "Três fragrâncias, em 100 g e 170 g. Escolha o tamanho e p..." | rgb(111, 91, 82), 16.8px | 32 2330 448 54 | 16 3599 358 54 | same |
| `img` doce-170.jpg | - | 32 2436 389 487 | 16 3704 358 448 | same |
| `h3` "Doce Entardecer" | rgb(71, 50, 40), 38.4px | 32 2938 389 38 | 16 4168 358 32 | same |
| `p.scent` "Cereja & Avelã" | rgb(71, 50, 40), 12px | 32 2988 389 19 | 16 4211 358 19 | same |
| `p.mood` "Aconchego, recompensa, fim de tarde" | rgb(111, 91, 82), 20.8px | 32 3014 389 26 | 16 4237 358 26 | same |
| `button` "100 g" | rgb(71, 50, 40), 14.72px border 1px rgb(208, 198, 188) | 32 3059 72 44 | 16 4282 72 44 | same |
| `button` "170 g" | rgb(247, 243, 238), 14.72px border 1px rgb(71, 50, 40) | 111 3059 72 44 | 95 4282 72 44 | same |
| `p.price` "R$ 65" | rgb(71, 50, 40), 18.4px | 199 3066 64 29 | 183 4289 64 29 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(247, 243, 238), 12.48px | 32 3117 389 48 | 16 4340 358 48 | same |
| `img` calma-170.jpg | - | 445 2436 389 487 | 16 4436 358 448 | same |
| `h3` "Calma" | rgb(71, 50, 40), 38.4px | 445 2938 389 38 | 16 4900 358 32 | same |
| `p.scent` "Lavanda Francesa" | rgb(71, 50, 40), 12px | 445 2988 389 19 | 16 4943 358 19 | same |
| `p.mood` "Descanso, desacelerar, noite" | rgb(111, 91, 82), 20.8px | 445 3014 389 26 | 16 4969 358 26 | same |
| `button` "100 g" | rgb(71, 50, 40), 14.72px border 1px rgb(208, 198, 188) | 445 3059 72 44 | 16 5014 72 44 | same |
| `button` "170 g" | rgb(247, 243, 238), 14.72px border 1px rgb(71, 50, 40) | 525 3059 72 44 | 95 5014 72 44 | same |
| `p.price` "R$ 65" | rgb(71, 50, 40), 18.4px | 613 3066 64 29 | 183 5021 64 29 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(247, 243, 238), 12.48px | 445 3117 389 48 | 16 5072 358 48 | same |
| `img` clara-170.jpg | - | 859 2436 389 487 | 16 5168 358 448 | same |
| `h3` "Clara Manhã" | rgb(71, 50, 40), 38.4px | 859 2938 389 38 | 16 5632 358 32 | same |
| `p.scent` "Chá Branco" | rgb(71, 50, 40), 12px | 859 2988 389 19 | 16 5675 358 19 | same |
| `p.mood` "Leveza, recomeço, frescor" | rgb(111, 91, 82), 20.8px | 859 3014 389 26 | 16 5701 358 26 | same |
| `button` "100 g" | rgb(71, 50, 40), 14.72px border 1px rgb(208, 198, 188) | 859 3059 72 44 | 16 5745 72 44 | same |
| `button` "170 g" | rgb(247, 243, 238), 14.72px border 1px rgb(71, 50, 40) | 938 3059 72 44 | 95 5745 72 44 | same |
| `p.price` "R$ 65" | rgb(71, 50, 40), 18.4px | 1026 3066 64 29 | 183 5753 64 29 | same |
| `a.cta` "Pedir no WhatsApp" | rgb(247, 243, 238), 12.48px | 859 3117 389 48 | 16 5804 358 48 | same |
| `h3.moments-title` "Quando acender?" | rgb(71, 50, 40), 36.8px | 32 3221 1216 59 | 16 5908 358 46 | same |
| `li` "Com o café da manhã" | rgb(71, 50, 40), 21.6px border 1px rgb(208, 198, 188) | 32 3300 286 41 | 16 5974 171 66 | same |
| `li` "No banho ao fim do dia" | rgb(71, 50, 40), 21.6px border 1px rgb(208, 198, 188) | 342 3300 286 41 | 203 5974 171 66 | same |
| `li` "Durante a leitura" | rgb(71, 50, 40), 21.6px border 1px rgb(208, 198, 188) | 652 3300 286 41 | 16 6056 171 41 | same |
| `li` "Antes de dormir" | rgb(71, 50, 40), 21.6px border 1px rgb(208, 198, 188) | 962 3300 286 41 | 203 6056 171 41 | same |
| `img` logo.svg | - | 352 3500 176 168 | 16 6229 176 168 | same |
| `h2` "Romantize seu dia" | rgb(71, 50, 40), 64px | 352 3692 437 63 | 16 6421 284 41 | same |
| `p` "Velas artesanais · 100% vegetais Feitas à mão em Florianó..." | rgb(111, 91, 82), 16.8px | 352 3773 412 54 | 16 6479 358 81 | same |
| `a.cta` "Falar no WhatsApp" | rgb(247, 243, 238), 12.48px | 352 3854 196 48 | 16 6588 358 48 | same |
| `a.quiet` "@romantize.home" | rgb(111, 91, 82), 15.2px | 352 3920 123 24 | 16 6653 123 24 | same |
| `footer.site-footer`  | bg rgb(234, 226, 214) | 0 4000 1280 85 | 0 6734 390 114 | same |
| `div.wrap.footer-inner`  | border 1px rgb(208, 198, 188) | 32 4000 1216 45 | 16 6734 358 74 | same |
| `p` "Romantize Home" | rgb(111, 91, 82), 14.72px | 32 4021 106 24 | 16 6755 106 24 | same |
| `p` "Florianópolis, SC · Velas artesanais" | rgb(111, 91, 82), 14.72px | 521 4021 218 24 | 156 6755 218 24 | same |
| `a` "+55 48 93618-2576" | rgb(111, 91, 82), 14.72px | 1121 4021 127 22 | 16 6785 127 22 | same |

### `/natal-2026/belem/`

States: dialog, filled, sending, dismissed, dismissedwin, skip, scrolled.

| Thing drawn | Colour / size | Box at 1280px | Box at 390px | Result |
| --- | --- | --- | --- | --- |
| `html`  | bg rgb(168, 69, 56) | 0 0 1280 2910 | 0 0 390 3163 | same |
| `body`  | bg rgb(100, 28, 22) | 0 0 1280 2910 | 0 0 390 3163 | same |
| `a.skip` "Ir para o conteúdo" | rgb(150, 46, 35), 16px | 16 -64 153 43 | 16 -64 153 43 | same |
| `img` hero.jpg | - | 0 0 1280 800 | 0 0 390 844 | same |
| `img.motif.motif-1` stable.svg | - | 117 821 245 237 | -19 857 133 129 | same |
| `img.motif.motif-2` star.svg | - | 979 21 102 117 | 331 7 53 61 | same |
| `img.motif.motif-3` star-small.svg | - | 995 982 185 212 | 306 950 102 117 | same |
| `img.motif.motif-4` star.svg | - | 241 874 75 85 | 7 9 42 48 | same |
| `img.motif.motif-5` star-small.svg | - | 139 1144 146 104 | -10 1128 80 93 | same |
| `img.motif.motif-6` star.svg | - | 1015 1272 110 87 | 326 1256 67 77 | same |
| `img.motif.motif-7` star-small.svg | - | 281 1435 58 64 | 0 1416 46 50 | same |
| `img.motif.motif-8` star.svg | - | 967 1564 78 91 | 339 1545 50 58 | same |
| `img.logo` logo.svg | - | 593 38 94 90 | 154 18 81 78 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(246, 235, 224), 11.2px | 368 135 544 16 | 19 103 352 16 | same |
| `p.kicker` "Devocional" | rgb(246, 235, 224), 11.2px | 591 351 97 16 | 146 386 97 16 | same |
| `h1` "Belém" | rgb(255, 250, 243), 115.2px | 522 381 236 101 | 115 413 160 69 | same |
| `p.invite` "Para ler com a vela acesa" | rgb(255, 250, 243), 22.4px | 540 496 201 30 | 109 493 172 26 | same |
| `p.epigraph` "E tu, Belém, de modo nenhum és a menor." | rgb(255, 250, 243), 27.2px | 431 706 417 60 | 36 769 317 51 | same |
| `cite` "Mateus 2, 6" | rgb(246, 235, 224), 11.2px | 438 750 404 16 | 43 804 304 16 | same |
| `svg`  | rgb(255, 250, 243), 16px | 560 841 160 24 | 115 884 160 24 | same |
| `p` "Existem tantos lugares em que um rei poderia nascer." | rgb(255, 250, 243), 24.8px | 368 887 544 37 | 19 930 352 63 | same |
| `p` "Palácios, castelos, cidades importantes. Todavia, o Rei d..." | rgb(255, 250, 243), 21.6px | 368 943 544 71 | 19 1014 352 95 | same |
| `p` "Belém, uma pequena cidade capaz de carregar o grande Deus..." | rgb(255, 250, 243), 21.6px | 368 1034 544 143 | 19 1130 352 158 | same |
| `p` "O Deus infinito escolheu a pequenez. A Glória se revelou ..." | rgb(255, 250, 243), 21.6px | 368 1195 544 71 | 19 1309 352 95 | same |
| `p` "Emanuel, Deus conosco!" | rgb(255, 250, 243), 21.6px | 368 1286 544 36 | 19 1425 352 32 | same |
| `p` "Talvez esperemos encontrar Deus nos lugares altos, nos mo..." | rgb(255, 250, 243), 21.6px | 368 1341 544 214 | 19 1477 352 253 | same |
| `svg`  | rgb(255, 250, 243), 21.6px | 633 1575 14 14 | 188 1753 14 14 | same |
| `p` "E na sua casa, há espaço para Deus?" | rgb(255, 250, 243), 21.6px | 368 1609 544 36 | 19 1789 352 32 | same |
| `p` "Que nossas casas sejam Betânias, que hospedam a Presença...." | rgb(255, 250, 243), 21.6px | 368 1664 544 214 | 19 1842 352 222 | same |
| `p` "Que nossas rotinas sejam atravessadas pela consciência de..." | rgb(255, 250, 243), 21.6px | 368 1897 544 71 | 19 2084 352 63 | same |
| `p` "Não precisamos construir palácios para recebê-lo. Basta a..." | rgb(255, 250, 243), 21.6px | 368 1988 544 71 | 19 2168 352 95 | same |
| `p` "Que Belém nos ensine a reconhecer a grandeza de Deus, mes..." | rgb(255, 250, 243), 21.6px | 368 2078 544 143 | 19 2284 352 158 | same |
| `p` "O Deus que escolheu Belém é o mesmo que te chama hoje par..." | rgb(255, 250, 243), 21.6px | 368 2240 544 71 | 19 2463 352 95 | same |
| `svg`  | rgb(255, 250, 243), 16px | 560 2349 160 24 | 115 2596 160 24 | same |
| `section.scent`  | bg rgba(42, 10, 8, 0.24) border 1px rgba(255, 250, 243, 0.24) | 368 2394 544 401 | 19 2641 352 407 | same |
| `h2` "O aroma" | rgb(246, 235, 224), 11.2px | 390 2420 500 16 | 35 2662 321 16 | same |
| `p.aroma-name` "Vinho tinto" | rgb(255, 250, 243), 43.2px | 390 2441 500 48 | 35 2684 321 35 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.24) | 390 2507 500 71 | 35 2737 321 96 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2522 42 42 | 49 2765 42 42 | same |
| `p.kicker` "Notas de saída" | rgb(246, 235, 224), 11.2px | 458 2521 418 16 | 103 2751 238 16 | same |
| `p.note` "Vinho, Canela, Notas Lactônicas" | rgb(255, 250, 243), 18.88px | 458 2539 418 25 | 103 2769 238 51 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.24) | 390 2587 500 71 | 35 2843 321 71 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2602 42 42 | 49 2858 42 42 | same |
| `p.kicker` "Notas de corpo" | rgb(246, 235, 224), 11.2px | 458 2601 418 16 | 103 2857 238 16 | same |
| `p.note` "Cravo, Ameixa, Morango" | rgb(255, 250, 243), 18.88px | 458 2619 418 25 | 103 2874 238 25 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.24) | 390 2668 500 71 | 35 2923 321 71 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2682 42 42 | 49 2938 42 42 | same |
| `p.kicker` "Notas de fundo" | rgb(246, 235, 224), 11.2px | 458 2681 418 16 | 103 2937 238 16 | same |
| `p.note` "Benjoim, Caramelo, Fava Tonka" | rgb(255, 250, 243), 18.88px | 458 2699 418 25 | 103 2955 238 25 | same |
| `p.weight` "Vela aromática · 150g" | rgb(246, 235, 224), 12.48px | 390 2754 500 20 | 35 3010 321 20 | same |
| `p.brand` "Romantize" | rgb(255, 250, 243), 21.6px | 368 2829 544 22 | 19 3082 352 22 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(246, 235, 224), 11.2px | 368 2856 544 16 | 19 3109 352 16 | same |
| `form.contact-card`  | bg rgb(168, 69, 56) border 1px rgba(255, 250, 243, 0.24) | 460 111 360 578 | 19 133 352 578 | same |
| `img.logo` logo.svg | - | 613 133 55 52 | 168 155 55 52 | same |
| `p.contact-lead` "A sua vela chegou." | rgb(255, 250, 243), 27.2px | 480 199 320 33 | 39 221 312 33 | same |
| `p.contact-phrase` "Aproveite a sua vela Romantize e tenha um tempo devociona..." | rgb(246, 235, 224), 15.2px | 480 248 320 66 | 39 270 312 66 | same |
| `label` "Seu nome" | rgb(246, 235, 224), 11.52px | 480 327 320 60 | 39 349 312 60 | same |
| `input` name | rgb(255, 250, 243), 16px border 1px rgb(255, 250, 243) | 480 350 320 37 | 39 372 312 37 | same |
| `label` "E-mail" | rgb(246, 235, 224), 11.52px | 480 401 320 60 | 39 423 312 60 | same |
| `input` email | rgb(255, 250, 243), 16px border 1px rgba(255, 250, 243, 0.24) | 480 424 320 37 | 39 446 312 37 | same |
| `label` "WhatsApp" | rgb(246, 235, 224), 11.52px | 480 474 320 60 | 39 496 312 60 | same |
| `input` whatsapp | rgb(255, 250, 243), 16px border 1px rgba(255, 250, 243, 0.24) | 480 497 320 37 | 39 519 312 37 | same |
| `p.contact-consent` "Concordo em receber novidades da Romantize." | rgb(246, 235, 224), 12.48px | 480 551 320 17 | 39 573 312 17 | same |
| `button` "Continuar" | rgb(100, 28, 22), 12.48px | 480 588 320 48 | 39 610 312 48 | same |
| `button.decline` "Não tenho interesse" | rgb(246, 235, 224), 12.8px | 581 650 117 20 | 136 672 117 20 | same |

### `/natal-2026/grande-alegria/`

States: dialog, filled, sending, dismissed, dismissedwin, skip, scrolled.

| Thing drawn | Colour / size | Box at 1280px | Box at 390px | Result |
| --- | --- | --- | --- | --- |
| `html`  | bg rgb(247, 243, 236) | 0 0 1280 2836 | 0 0 390 3090 | same |
| `body`  | bg rgb(227, 211, 192) | 0 0 1280 2836 | 0 0 390 3090 | same |
| `a.skip` "Ir para o conteúdo" | rgb(241, 238, 231), 16px | 16 -64 153 43 | 16 -64 153 43 | same |
| `img` hero.jpg | - | 0 0 1280 800 | 0 0 390 844 | same |
| `img.motif.motif-1` bells.svg | - | 117 821 246 240 | -19 857 133 130 | same |
| `img.motif.motif-2` star.svg | - | 981 21 98 95 | 332 7 51 50 | same |
| `img.motif.motif-3` sprig.svg | - | 995 982 185 212 | 306 950 102 121 | same |
| `img.motif.motif-4` leaf.svg | - | 242 874 73 76 | 8 9 41 43 | same |
| `img.motif.motif-5` holly.svg | - | 139 1144 146 104 | -11 1128 81 96 | same |
| `img.motif.motif-6` bell.svg | - | 1015 1272 110 87 | 326 1256 67 79 | same |
| `img.motif.motif-7` berry.svg | - | 282 1435 56 58 | 1 1416 44 46 | same |
| `img.motif.motif-8` star.svg | - | 969 1564 76 73 | 339 1545 49 47 | same |
| `img.logo` logo.svg | - | 593 38 94 90 | 154 18 81 78 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(110, 75, 62), 11.2px | 368 135 544 16 | 19 103 352 16 | same |
| `p.kicker` "Devocional" | rgb(110, 75, 62), 11.2px | 591 284 97 16 | 146 341 97 16 | same |
| `h1` "Grande Alegria" | rgb(74, 52, 44), 115.2px | 422 314 437 203 | 47 368 296 137 | same |
| `p.invite` "Para ler com a vela acesa" | rgb(74, 52, 44), 22.4px | 540 563 201 30 | 109 538 172 26 | same |
| `p.epigraph` "Eu vos anuncio uma grande alegria." | rgb(74, 52, 44), 27.2px | 460 706 360 60 | 58 769 274 51 | same |
| `cite` "Lucas 2, 10" | rgb(110, 75, 62), 11.2px | 467 750 347 16 | 64 804 261 16 | same |
| `svg`  | rgb(212, 72, 24), 16px | 560 841 160 24 | 115 884 160 24 | same |
| `p` "Um menino nos foi dado." | rgb(74, 52, 44), 24.8px | 368 887 544 37 | 19 930 352 32 | same |
| `p` "Um simples choro de bebê que anunciava a Esperança invadi..." | rgb(74, 52, 44), 21.6px | 368 943 544 71 | 19 983 352 95 | same |
| `p` "Grande Alegria invade o coração, afinal, teríamos paz com..." | rgb(74, 52, 44), 21.6px | 368 1034 544 107 | 19 1098 352 127 | same |
| `p` "Desde o princípio havia um desejo no coração do Pai: comu..." | rgb(74, 52, 44), 21.6px | 368 1160 544 143 | 19 1246 352 190 | same |
| `p` "Grande alegria nos é anunciada, o sangue de Cristo fala m..." | rgb(74, 52, 44), 21.6px | 368 1321 544 107 | 19 1457 352 127 | same |
| `p` "A grande alegria do Natal não é a ausência de momentos di..." | rgb(74, 52, 44), 21.6px | 368 1447 544 178 | 19 1604 352 190 | same |
| `p` "Emanuel, Deus conosco!" | rgb(74, 52, 44), 21.6px | 368 1645 544 36 | 19 1815 352 32 | same |
| `p` "O nascimento do Salvador ecoa até nossos dias, trazendo g..." | rgb(74, 52, 44), 21.6px | 368 1700 544 143 | 19 1867 352 158 | same |
| `p` "Podemos olhar com Esperança para o passado, para o presen..." | rgb(74, 52, 44), 21.6px | 368 1861 544 107 | 19 2047 352 127 | same |
| `svg`  | rgb(74, 52, 44), 21.6px | 633 1989 14 14 | 188 2196 14 14 | same |
| `p` "Talvez hoje você precise parar e ouvir novamente a boa no..." | rgb(74, 52, 44), 21.6px | 368 2023 544 214 | 19 2232 352 253 | same |
| `svg`  | rgb(212, 72, 24), 16px | 560 2275 160 24 | 115 2523 160 24 | same |
| `section.scent`  | bg rgba(74, 52, 44, 0.05) border 1px rgba(74, 52, 44, 0.16) | 368 2320 544 401 | 19 2568 352 407 | same |
| `h2` "O aroma" | rgb(110, 75, 62), 11.2px | 390 2346 500 16 | 35 2589 321 16 | same |
| `p.aroma-name` "Laranja & Canela" | rgb(74, 52, 44), 43.2px | 390 2367 500 48 | 35 2610 321 35 | same |
| `li`  | bg rgba(255, 252, 248, 0.74) border 1px rgba(74, 52, 44, 0.16) | 390 2433 500 71 | 35 2664 321 71 | same |
| `svg`  | rgb(212, 72, 24), 16px | 404 2448 42 42 | 49 2679 42 42 | same |
| `p.kicker` "Notas de saída" | rgb(110, 75, 62), 11.2px | 458 2447 418 16 | 103 2678 238 16 | same |
| `p.note` "Limão, Bergamota, Laranja" | rgb(74, 52, 44), 18.88px | 458 2465 418 25 | 103 2695 238 25 | same |
| `li`  | bg rgba(255, 252, 248, 0.74) border 1px rgba(74, 52, 44, 0.16) | 390 2513 500 71 | 35 2744 321 96 | same |
| `svg`  | rgb(212, 72, 24), 16px | 404 2528 42 42 | 49 2772 42 42 | same |
| `p.kicker` "Notas de corpo" | rgb(110, 75, 62), 11.2px | 458 2527 418 16 | 103 2758 238 16 | same |
| `p.note` "Eucalipto, Rosa, Gengibre, Canela" | rgb(74, 52, 44), 18.88px | 458 2545 418 25 | 103 2776 238 51 | same |
| `li`  | bg rgba(255, 252, 248, 0.74) border 1px rgba(74, 52, 44, 0.16) | 390 2594 500 71 | 35 2850 321 71 | same |
| `svg`  | rgb(212, 72, 24), 16px | 404 2608 42 42 | 49 2864 42 42 | same |
| `p.kicker` "Notas de fundo" | rgb(110, 75, 62), 11.2px | 458 2607 418 16 | 103 2864 238 16 | same |
| `p.note` "Cravo" | rgb(74, 52, 44), 18.88px | 458 2625 418 25 | 103 2881 238 25 | same |
| `p.weight` "Vela aromática · 150g" | rgb(110, 75, 62), 12.48px | 390 2680 500 20 | 35 2937 321 20 | same |
| `p.brand` "Romantize" | rgb(74, 52, 44), 21.6px | 368 2755 544 22 | 19 3009 352 22 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(110, 75, 62), 11.2px | 368 2782 544 16 | 19 3036 352 16 | same |
| `form.contact-card`  | bg rgb(247, 243, 236) border 1px rgba(74, 52, 44, 0.16) | 460 111 360 578 | 19 133 352 578 | same |
| `img.logo` logo.svg | - | 613 133 55 52 | 168 155 55 52 | same |
| `p.contact-lead` "A sua vela chegou." | rgb(74, 52, 44), 27.2px | 480 199 320 33 | 39 221 312 33 | same |
| `p.contact-phrase` "Aproveite a sua vela Romantize e tenha um tempo devociona..." | rgb(110, 75, 62), 15.2px | 480 248 320 66 | 39 270 312 66 | same |
| `label` "Seu nome" | rgb(110, 75, 62), 11.52px | 480 327 320 60 | 39 349 312 60 | same |
| `input` name | rgb(74, 52, 44), 16px border 1px rgb(74, 52, 44) | 480 350 320 37 | 39 372 312 37 | same |
| `label` "E-mail" | rgb(110, 75, 62), 11.52px | 480 401 320 60 | 39 423 312 60 | same |
| `input` email | rgb(74, 52, 44), 16px border 1px rgba(74, 52, 44, 0.16) | 480 424 320 37 | 39 446 312 37 | same |
| `label` "WhatsApp" | rgb(110, 75, 62), 11.52px | 480 474 320 60 | 39 496 312 60 | same |
| `input` whatsapp | rgb(74, 52, 44), 16px border 1px rgba(74, 52, 44, 0.16) | 480 497 320 37 | 39 519 312 37 | same |
| `p.contact-consent` "Concordo em receber novidades da Romantize." | rgb(110, 75, 62), 12.48px | 480 551 320 17 | 39 573 312 17 | same |
| `button` "Continuar" | rgb(255, 250, 243), 12.48px | 480 588 320 48 | 39 610 312 48 | same |
| `button.decline` "Não tenho interesse" | rgb(110, 75, 62), 12.8px | 581 650 117 20 | 136 672 117 20 | same |

### `/natal-2026/tesouros/`

States: dialog, filled, sending, dismissed, dismissedwin, skip, scrolled.

| Thing drawn | Colour / size | Box at 1280px | Box at 390px | Result |
| --- | --- | --- | --- | --- |
| `html`  | bg rgb(106, 125, 82) | 0 0 1280 3179 | 0 0 390 3444 | same |
| `body`  | bg rgb(58, 74, 49) | 0 0 1280 3179 | 0 0 390 3444 | same |
| `a.skip` "Ir para o conteúdo" | rgb(93, 111, 73), 16px | 16 -64 153 43 | 16 -64 153 43 | same |
| `img` hero.jpg | - | 0 0 1280 800 | 0 0 390 844 | same |
| `img.motif.motif-1` gifts.svg | - | 115 821 250 278 | -21 857 136 156 | same |
| `img.motif.motif-2` star.svg | - | 979 21 102 115 | 331 7 53 60 | same |
| `img.motif.motif-3` garland.svg | - | 1002 981 171 112 | 310 950 94 62 | same |
| `img.motif.motif-4` bow.svg | - | 243 874 71 69 | 8 9 40 39 | same |
| `img.motif.motif-5` ribbon.svg | - | 140 1144 144 87 | -8 1128 74 45 | same |
| `img.motif.motif-6` bauble.svg | - | 1015 1272 110 87 | 327 1256 65 65 | same |
| `img.motif.motif-7` star.svg | - | 281 1435 58 64 | 0 1416 45 50 | same |
| `img.motif.motif-8` bow.svg | - | 969 1564 75 72 | 339 1545 48 47 | same |
| `img.logo` logo.svg | - | 593 38 94 90 | 154 18 81 78 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(243, 238, 228), 11.2px | 368 135 544 16 | 19 103 352 16 | same |
| `p.kicker` "Devocional" | rgb(243, 238, 228), 11.2px | 591 332 97 16 | 146 372 97 16 | same |
| `h1` "Tesouros" | rgb(255, 250, 243), 115.2px | 475 362 330 101 | 83 399 224 69 | same |
| `p.invite` "Para ler com a vela acesa" | rgb(255, 250, 243), 22.4px | 540 478 201 30 | 109 479 172 26 | same |
| `p.epigraph` "Abrindo os seus tesouros, ofertaram-lhe dádivas." | rgb(255, 250, 243), 27.2px | 416 669 448 96 | 22 742 345 78 | same |
| `cite` "Mateus 2, 11" | rgb(243, 238, 228), 11.2px | 422 750 435 16 | 29 804 332 16 | same |
| `svg`  | rgb(255, 250, 243), 16px | 560 841 160 24 | 115 884 160 24 | same |
| `p` "Diante do Rei, o que oferecer?" | rgb(255, 250, 243), 24.8px | 368 887 544 37 | 19 930 352 32 | same |
| `p` "Àquele que tem tudo e todos em suas mãos, o que eu poderi..." | rgb(255, 250, 243), 21.6px | 368 943 544 71 | 19 983 352 95 | same |
| `p` "Será que existe apenas um centímetro quadrado no mundo do..." | rgb(255, 250, 243), 21.6px | 368 1034 544 71 | 19 1098 352 95 | same |
| `p` "O Deus alto e sublime. O Deus encarnado. O Criador de tod..." | rgb(255, 250, 243), 21.6px | 368 1124 544 71 | 19 1214 352 63 | same |
| `p` "O Senhor, diante de quem todo homem há de se render, agor..." | rgb(255, 250, 243), 21.6px | 368 1215 544 107 | 19 1298 352 127 | same |
| `p` "Emanuel, Deus conosco." | rgb(255, 250, 243), 21.6px | 368 1341 544 36 | 19 1446 352 32 | same |
| `p` "O Eterno se veste de finitude. O Grande Eu Sou pede colo...." | rgb(255, 250, 243), 21.6px | 368 1395 544 178 | 19 1498 352 190 | same |
| `p` "Diante dele, os magos se prostram. Abrem seus tesouros e ..." | rgb(255, 250, 243), 21.6px | 368 1593 544 178 | 19 1709 352 222 | same |
| `p` "O ouro diante do Rei. O incenso diante daquele que é dign..." | rgb(255, 250, 243), 21.6px | 368 1790 544 107 | 19 1952 352 127 | same |
| `svg`  | rgb(255, 250, 243), 21.6px | 633 1918 14 14 | 188 2101 14 14 | same |
| `p` "Mas o que oferecer ao Deus que não precisa de nada? Talve..." | rgb(255, 250, 243), 21.6px | 368 1952 544 178 | 19 2137 352 190 | same |
| `p` "Aquele que é o bem mais precioso nos convida a abandonar ..." | rgb(255, 250, 243), 21.6px | 368 2149 544 178 | 19 2347 352 222 | same |
| `p` "Hoje, diante do Rei, não precisamos apresentar uma versão..." | rgb(255, 250, 243), 21.6px | 368 2347 544 178 | 19 2590 352 222 | same |
| `p` "Chegar já é o começo do presente." | rgb(255, 250, 243), 21.6px | 368 2544 544 36 | 19 2832 352 32 | same |
| `svg`  | rgb(255, 250, 243), 16px | 560 2617 160 24 | 115 2902 160 24 | same |
| `section.scent`  | bg rgba(20, 28, 14, 0.24) border 1px rgba(255, 250, 243, 0.26) | 368 2663 544 401 | 19 2947 352 382 | same |
| `h2` "O aroma" | rgb(243, 238, 228), 11.2px | 390 2689 500 16 | 35 2968 321 16 | same |
| `p.aroma-name` "Cedro & Mirra" | rgb(255, 250, 243), 43.2px | 390 2710 500 48 | 35 2990 321 35 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.26) | 390 2776 500 71 | 35 3043 321 71 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2790 42 42 | 49 3058 42 42 | same |
| `p.kicker` "Notas de saída" | rgb(243, 238, 228), 11.2px | 458 2790 418 16 | 103 3057 238 16 | same |
| `p.note` "Notas cítricas, mirra" | rgb(255, 250, 243), 18.88px | 458 2807 418 25 | 103 3075 238 25 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.26) | 390 2856 500 71 | 35 3123 321 71 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2871 42 42 | 49 3138 42 42 | same |
| `p.kicker` "Notas de corpo" | rgb(243, 238, 228), 11.2px | 458 2870 418 16 | 103 3137 238 16 | same |
| `p.note` "Incenso" | rgb(255, 250, 243), 18.88px | 458 2887 418 25 | 103 3155 238 25 | same |
| `li`  | bg rgba(255, 250, 243, 0.08) border 1px rgba(255, 250, 243, 0.26) | 390 2936 500 71 | 35 3204 321 71 | same |
| `svg`  | rgb(255, 250, 243), 16px | 404 2951 42 42 | 49 3218 42 42 | same |
| `p.kicker` "Notas de fundo" | rgb(243, 238, 228), 11.2px | 458 2950 418 16 | 103 3217 238 16 | same |
| `p.note` "Âmbar, cedro" | rgb(255, 250, 243), 18.88px | 458 2968 418 25 | 103 3235 238 25 | same |
| `p.weight` "Vela aromática · 150g" | rgb(243, 238, 228), 12.48px | 390 3023 500 20 | 35 3290 321 20 | same |
| `p.brand` "Romantize" | rgb(255, 250, 243), 21.6px | 368 3097 544 22 | 19 3362 352 22 | same |
| `p.edition` "Coleção de Natal · 2026" | rgb(243, 238, 228), 11.2px | 368 3125 544 16 | 19 3390 352 16 | same |
| `form.contact-card`  | bg rgb(106, 125, 82) border 1px rgba(255, 250, 243, 0.26) | 460 111 360 578 | 19 133 352 578 | same |
| `img.logo` logo.svg | - | 613 133 55 52 | 168 155 55 52 | same |
| `p.contact-lead` "A sua vela chegou." | rgb(255, 250, 243), 27.2px | 480 199 320 33 | 39 221 312 33 | same |
| `p.contact-phrase` "Aproveite a sua vela Romantize e tenha um tempo devociona..." | rgb(243, 238, 228), 15.2px | 480 248 320 66 | 39 270 312 66 | same |
| `label` "Seu nome" | rgb(243, 238, 228), 11.52px | 480 327 320 60 | 39 349 312 60 | same |
| `input` name | rgb(255, 250, 243), 16px border 1px rgb(255, 250, 243) | 480 350 320 37 | 39 372 312 37 | same |
| `label` "E-mail" | rgb(243, 238, 228), 11.52px | 480 401 320 60 | 39 423 312 60 | same |
| `input` email | rgb(255, 250, 243), 16px border 1px rgba(255, 250, 243, 0.26) | 480 424 320 37 | 39 446 312 37 | same |
| `label` "WhatsApp" | rgb(243, 238, 228), 11.52px | 480 474 320 60 | 39 496 312 60 | same |
| `input` whatsapp | rgb(255, 250, 243), 16px border 1px rgba(255, 250, 243, 0.26) | 480 497 320 37 | 39 519 312 37 | same |
| `p.contact-consent` "Concordo em receber novidades da Romantize." | rgb(243, 238, 228), 12.48px | 480 551 320 17 | 39 573 312 17 | same |
| `button` "Continuar" | rgb(42, 54, 34), 12.48px | 480 588 320 48 | 39 610 312 48 | same |
| `button.decline` "Não tenho interesse" | rgb(243, 238, 228), 12.8px | 581 650 117 20 | 136 672 117 20 | same |

