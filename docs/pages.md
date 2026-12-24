# Pages

Read this file before creating, editing, or analyzing a page. Also read [Development](development.md). Reading both is mandatory.

## Where a page lives

- `apps/web/app/routes.ts` lists every address.
- `apps/web/app/routes/<page>.tsx` connects an address to its page: metadata, stylesheets, and component.
- `apps/web/app/features/<feature>/` holds the page itself: components, copy, styles, and rules.
- `apps/web/app/components/` holds what more than one page uses. When you change something there, check every page that uses it.
- `apps/web/public/` holds images, served at the same path: `public/assets/hero.jpg` is `/assets/hero.jpg`.

Write code, identifiers, comments, and docs in English. Write visitor-facing copy in Portuguese. Keep approved copy unless the task is to change it.

## Current pages

| Address | Feature | Content |
| --- | --- | --- |
| `/` | `features/home` | One full-screen photo per collection, then two fixed ones: `sections.ts`. While a candle of the collection is for sale, its photo has "Comprar", which opens `QuickBuyList` in the side panel |
| `/velas`, `/colecoes/<slug>` | `features/listing` | The candles, with views, filters and order, all kept in the address: `listing.ts` |
| `/velas/<slug>` | `features/candle` | One candle: `candle.ts`, and the side panels' copy in `candle-details.tsx`. `?tamanho=170-g` opens it with that size chosen: the CRM sends this address to customers |
| `/busca?q=` | `features/search` | What a search finds: `search.ts` |
| `/sacola` | `features/store` | The bag, which also opens beside any page: `bag.ts` has its rules. The browser keeps sizes and quantities; names, prices and stock come from today's catalog |
| `/checkout` | `features/store` | The purchase of what is in the bag: `checkout.ts` has its rules. See [Development](development.md#the-store) |
| `/pedidos/<number>#<key>` | `features/store` | One order: its payment by Pix or card, where it is, its tracking code, its cancellation while it is not paid, the request to cancel it afterwards, and its refund |
| `/venda/<id>#<key>` | `features/store` | A sale agreed on WhatsApp, for the customer or the team to complete and pay. See [Development](development.md#superbaileys) |
| `/conta` and below it | `features/account` | The customer's account: orders, addresses, data, and the pages that open it. See [Development](development.md#customer-accounts) |
| `/nossa-historia` | `features/brand` | The brand |
| `/como-acender`, `/ajuda`, `/envio-e-trocas`, `/privacidade`, `/termos` | `features/help` | Help and policies |
| `/natal-2026/belem/` | `features/natal` | `candles/belem.tsx`, colors in `candles/belem.css` |
| `/natal-2026/grande-alegria/` | `features/natal` | `candles/grande-alegria.tsx`, colors in `candles/grande-alegria.css` |
| `/natal-2026/tesouros/` | `features/natal` | `candles/tesouros.tsx`, colors in `candles/tesouros.css` |
| `/admin` | `features/admin` | The team panel: see [Development](development.md#the-team-panel). It has its own design system and stylesheet, and no Google tag. `/admin/vendas` leads to `/admin/pedidos` |

`/privacidade` describes what the code does with data: when that changes, change the page too. Texts that wait for the owner are in [copy-todo.md](dev/copy-todo.md).

The candles, prices, texts, photos, collections, banners and company data come from the API on every visit, never from the code. The team edits them in `/admin`. A collection gets its `/colecoes/<slug>` when it is created, and renaming it keeps that address. It shows on the site while it has a candle there. Customers share all of these addresses, so a change needs a redirect.

The `/natal-2026/` addresses are printed as QR codes on the packaging and on the fair cards (`print/`). They must never change or stop answering.

## Large photos

`bannerPhoto` in `features/site` chooses the photos of a place, and `BannerPicture` draws them: one shape for computers and one for phones. A missing shape uses the other, and a place without photos keeps the brown background, so its text must stay readable on both. To let the team edit a new place, add a row to `banners` in a migration. `/admin/vitrine` lists every row, and the page reads it from `site.banners`. The panel calls all of these "Uma das fotos grandes da página inicial", so change that text with the first place that is not on the home.

## Adding a page

1. Create the feature and its route file, and add the address to `routes.ts`.
2. Add the address to `prerender` in `apps/web/react-router.config.ts` when the page is the same for every visitor. Write it with a trailing slash.
3. Link the page's stylesheets from its route. A page of the site, which is every one except the readings and the panel, goes inside `SitePage` from `features/site`, uses `siteLinks` and `siteMeta` from `head.ts`, and adds its own stylesheet after the shared `site.css`. The readings and the panel have their own styles, and these must never meet on one page.
4. Read the catalog with `readSite()` from `features/site/catalog.server.ts`. When it cannot be read, answer 503, not 404, except on `/`, which answers 200 because the server's health check opens it, and on the brand, help and policy pages, which need no candle.
5. Link pages of the site with a plain `<a>`, so that each one loads anew. Only the lists change in place.

## Cookies

`components/google-tag.tsx` is the only code that adds the Google tag. On the site it waits for "Aceitar" in the notice (`features/site/cookie-notice.tsx`); the answer stays in the browser as `localStorage["romantize-cookies"]`, `yes` or `no`. The readings ask nothing and load it, unless the visitor refused. A new measuring tool must follow the same answer.

The purchase pages and the account never load it, whatever the visitor answered. A new page with a customer's data goes into the same rule, in `root.tsx`.

While the notice is open, its height is in the CSS variable `--notice`. Anything fixed to the bottom of the screen must rise by it.

## Brand files

The official logo files are `assets/logo.svg` and `assets/logo.png`, at the repository root. Those files are the source. `apps/web/public` holds the versions the pages serve, including the favicons linked from the home.
