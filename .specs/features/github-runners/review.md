verified_sha: 37cb528cc91bbf9538692fd72eec564da054c2f5

**Verdict:** the change is correct and complete as code: all four jobs are back on `ubuntu-latest`. But the outcome asked for, checks running on GitHub Actions, does not happen yet: GitHub refuses the jobs because of the account's payment or spending limit. Only the owner can clear that. Do not merge before `check` passes, or `main` stops being checked and published.

| The request | What was built |
| --- | --- |
| "Mude pra usar o Gh Actions" | `check`, `e2e`, `containers` and `publish` all use `ubuntu-latest`; no `self-hosted` is left in `ci.yml` |
| "de novo" | Compared with 5ce35fb, the last version on GitHub's machines, `ci.yml` differs only by a comment, `--maxWorkers=2` and `--workers=2`. `--with-deps` is back. Order, conditions, permissions and secrets are unchanged |

## Findings

1. **GitHub does not start any job, so nothing is checked, and after a merge nothing would be published.**
   - Probe: read the run of this commit, 51471624703, with `gh api` (`/actions/runs/51471624703/jobs` and the annotations of `check`).
   - Returned: `check` has label `ubuntu-latest`, no runner, 0 steps, `failure` after 8 seconds; `e2e`, `containers` and `publish` were skipped. Annotation: "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings".
   - Effect: `publish` needs the three other jobs, so once merged every push to `main` fails and the test address stays on its old version. On the owner's runners, the last push to `main` (51195012939) passed all four jobs.
   - No code change fixes it. The owner has to settle the payment or raise the limit at https://github.com/settings/billing; then run `check` again and merge. `docs/development.md` describes this symptom, but only the owner can act on it, so they must be told.

## Notes

- The description of pull request 35 says that it proves that GitHub accepts the jobs and that `check` passes; at this commit neither is true.
- `e2e`, `containers` and `publish` run only on `main`, so on GitHub's machines they stay unproven until the first push after the merge.
- Pull request 34 has a `check` queued for `romantize-ci` since 2026-12-23 23:04 UTC, over an hour, so that runner may be offline or busy (its status could not be read from here). It needs a new run with the new workflow after this merge.
- The runners on `home-server` stay installed and, if the PC is on, connected; the request did not ask to remove them, and AD-067 and the documentation say so.
- `--maxWorkers=2` and `--workers=2` were chosen for the owner's machines and stay; harmless, at most slower.
