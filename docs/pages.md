# Landing pages

Read this file before creating, editing, or analyzing a page. Also read [Netlify](netlify.md). Then use the `landing-page-factory` skill. Both steps are mandatory.

## Layout

Each landing page lives in `pages/<slug>/` and keeps its own copy, assets, styles, and behavior.

A page folder contains:

- `index.html` — the page, including its visitor-facing copy
- the styles and behavior that belong only to this page
- `assets/` — images, the logo files this page serves, and its favicon artwork
- `netlify.toml` — the page route and publish settings, created with the page

Write code, identifiers, comments, and docs in English. Write visitor-facing copy in the language named by that page's brief. For Romantize Home, that language is Portuguese. Keep approved copy unless the task is to change it.

Do not put one page's files in another page's folder. Share code only when more than one page needs the same behavior, and then check every page that uses it.

## Routes

The public path is the `# route:` line in the page's `netlify.toml`.

The institutional page is `pages/institutional`. Its route is `/`, so it is the index of `romantize.com`.

A later page uses its own folder and a path such as `/launch/`. Only one page may use `/`.

## Brand files

The official logo files live at the repository root:

- `assets/logo.svg`
- `assets/logo.png`

Those files are the source. A page copies or derives what it publishes into its own `assets/`, because a page is published without the rest of the repository.

The institutional page serves:

- `assets/logo.svg` — the official mark and script wordmark, cropped to the artwork
- `assets/favicon.svg` — the mark alone
- `assets/favicon-32.png` and `assets/favicon-16.png`
- `assets/apple-touch-icon.png`
- `favicon.ico` beside `index.html`

A page that will be served at `/` needs those favicon files, linked from `index.html`.
