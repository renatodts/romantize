# Romantize

This repository holds the Romantize site (`apps/web`), its API (`apps/api`), and what they share (`packages/core`). It serves only romantize.com.

## Required before any file change

Load the `tlc-spec-lean` skill before creating or editing any file in this repository. It is installed at `.agents/skills/tlc-spec-lean/SKILL.md`, and `.claude/skills/tlc-spec-lean` links to it.

- Load it for every task, however small. Let the skill's own rules decide how much of its process applies, including when it does not apply. Do not skip it on your own judgment.
- When the skill's rules say that it, or part of its process, is not needed, tell the project owner which rule says so, then continue.

## Required before any page work

Before creating, editing, or analyzing a page, read `docs/pages.md` and `docs/development.md`. Reading both is mandatory.

## Language

- Write all code and repository documentation in English, including identifiers, comments, and developer-facing notes.
- Use the language specified in the page brief for visitor-facing copy. Preserve approved copy unless the task calls for changes.
- Use Portuguese when communicating with the project owner.

## Page boundaries

- Keep each page's copy, page-specific styles, and behavior together in its feature folder. Keep related steps, such as a signup form and its thank-you page, in the same feature.
- Share components and utilities when multiple pages need the same behavior. When changing shared code, check the pages that use it.
- Follow the decisions in `.specs/STATE.md` and the conventions already in the code.

## Build and verify

- Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run e2e` before calling a change done.
- Use the brief to identify the primary call to action and its destination, such as checkout, signup and delivery, contact, or booking.
- Flag missing production details in handoff notes. Use confirmed offers, claims, and destinations in visitor-facing copy.
- Check the affected page at mobile and desktop widths. Verify that its primary action reaches the intended destination. For forms, check validation, error and success states, and delivery when applicable. Record any checks that require access to the target environment.
