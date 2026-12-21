verified_sha: 46119d6aaf4e2809b2b9bfdd0295b841aaf4a97b

**Verdict:** the change does what the request asks. No probe found wrong behavior. The workflow was not seen running on GitHub: it was checked by reading it and by running its commands locally.

| Request | Built |
| --- | --- |
| "testes unitários, linters" on PRs | the `check` job runs `npm run lint` and `npm test`, with types and the build |
| "em todas as PRs (nao só as pra main)" | `on: pull_request` has no branch or path filter, and `check` has no `if` |
| "testes E2E antes do deploy na main" | `publish` needs `check`, `e2e` and `containers`; a failed or skipped one stops it |
| "teste e2e é mais caro" | `e2e` runs only on a push to `main`, and only after `check` passes |

Run at this commit: lint, types, 47 unit and API tests, build and 46 browser tests all pass. `npm ci --dry-run` accepts the lockfile.

Probe, in a scratch copy: a component with an unused variable, `debugger`, an image without `alt`, a conditional hook and a missing effect dependency. `npm run lint` returned 4 errors and 2 warnings, exit 1. Warnings alone were not probed; `--error-on-warnings` is set for them.

## Findings

None.

## Notes

- The `containers` job ran on every pull request before and now runs only on `main`. The request did not ask for that, so a broken Dockerfile or `compose.yaml` is now first seen after the merge; it still stops publishing. Not probed.
- AD-010 in `.specs/STATE.md` gives Renato's words as the source for moving the containers too, but they name only the E2E tests. `docs/development.md` gives a reason only for the browser tests, and does not suggest running the containers before a merge.
- `main` has no branch protection or ruleset on GitHub (read with `gh api`), so a pull request with a failing check can still be merged. Requiring `check` is a repository setting, outside this diff.
- An E2E failure is seen only after the merge, so `main` can hold a commit that is not published. This follows from the request, and the documentation says it.
