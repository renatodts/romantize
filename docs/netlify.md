# Netlify

Read this file before creating, editing, or analyzing a page. Also read [Pages](pages.md). Then use the `landing-page-factory` skill. Both steps are mandatory.

The site will be deployed on Netlify later. Creating a page includes creating its Netlify config. Do not deploy, change DNS, or attach `romantize.com` unless that was requested.

## What Netlify runs

The repository root `netlify.toml` is the site config Netlify reads. It runs `scripts/publish-site.sh` and publishes the `site/` directory.

`site/` is generated. Do not edit it and do not commit it.

The script reads every `pages/<slug>/netlify.toml`, takes the route from the first `# route:` line, and copies that page into `site/<route>`. It does not copy the page's `netlify.toml`. The institutional route `/` is copied to `site/`, which is `https://romantize.com/`.

While copying a page, the script inserts `shared/google-tag.html` into every HTML file, after the viewport meta. The Google tag is inline in the published page, so the browser does not request a separate script from this site.

## Config that belongs to the page

Create `pages/<slug>/netlify.toml` in the same change as the page. Start it like this:

```toml
# route: /example/
# Required for every landing page. The publish script reads the route above.

[build]
  publish = "."
```

Rules:

- The route starts with `/`.
- Use `/` only for the page that is the domain index. Today that is `pages/institutional`.
- Use a trailing slash for any other path, for example `/launch/`.
- Keep the page's assets on relative URLs so they still resolve after the page is copied to its route.
- If two pages declare the same route, the publish script fails.

Headers that apply to the whole site stay in the root `netlify.toml`. A header or redirect that belongs to one page is added there only when that page needs it, with a comment naming the page.

## Not done yet

These stay pending until a deploy is requested:

- the Netlify account, team, and site
- the production and preview environments
- DNS for `romantize.com` and the TLS certificate
- a check of the public URL, its assets, and the WhatsApp links on that URL
