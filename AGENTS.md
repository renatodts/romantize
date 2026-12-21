# Landing Page Factory

This repository hosts multiple landing pages. Each page has its own brief, audience, visual identity, and conversion goal.

## Required before any file change

Load the `tlc-spec-lean` skill before creating or editing any file in this repository. It is installed at `.agents/skills/tlc-spec-lean/SKILL.md`, and `.claude/skills/tlc-spec-lean` links to it.

- Load it for every task, however small. Let the skill's own rules decide how much of its process applies, including when it does not apply. Do not skip it on your own judgment.
- When the skill's rules say that it, or part of its process, is not needed, tell the project owner which rule says so, then continue.
- For page work, use it together with the `landing-page-factory` skill. One does not replace the other.

## Required before any page work

Before creating, editing, or analyzing a landing page:

1. Read `docs/pages.md` and `docs/netlify.md`. Reading both is mandatory.
2. Use the `landing-page-factory` skill. Using it is mandatory for every page you create, edit, or analyze.

Create the page's `netlify.toml` in the same change as the page. The institutional page is served at `/` on `romantize.com`.

## Language

- Write all code and repository documentation in English, including identifiers, comments, and developer-facing notes.
- Use the language specified in the page brief for visitor-facing copy. Preserve approved copy unless the task calls for changes.
- Use Portuguese when communicating with the project owner.

## Page boundaries

- Keep each page's copy, assets, and page-specific styles and behavior together. Keep related steps, such as a signup form and its thank-you page, in the same page scope.
- Share components and utilities when multiple pages need the same behavior. When changing shared code, check the pages that use it.
- Follow the repository's established stack and conventions as they emerge. For the first page, choose the simplest setup that meets its brief.

## Build and verify

- Use the `landing-page-factory` skill. This is mandatory when creating, editing, or analyzing a page. Use the brief to identify the primary call to action and its destination, such as checkout, signup and delivery, contact, or booking.
- Flag missing production details in handoff notes. Use confirmed offers, claims, and destinations in visitor-facing copy.
- Check the affected page at mobile and desktop widths. Verify that its primary action reaches the intended destination. For forms, check validation, error and success states, and delivery when applicable. Record any checks that require access to the target environment.
