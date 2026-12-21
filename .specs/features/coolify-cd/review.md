verified_sha: e57ea1d3c81489a457f81039bbc00119c16ea14a
fix_pass_sha: 8b6f8cf8e3092f01249b9faea104be4c162119d4

**Verdict:** two problems in the publish workflow, both against the letter of criteria 2 and 12. No lost, duplicated or restored contact was found, and nothing reaches romantize.com. Criteria 2, 3 (in part) and 5 cannot be seen working yet: nothing has been deployed to the test address.

## Findings

1. **The wait gives up after 5 minutes, not 10 (criterion 2).** `.github/workflows/ci.yml`, step "Wait for this commit to answer": 60 attempts with `sleep 5`. While the old version keeps answering quickly, which is the normal case during a deployment, that is about 300 seconds. A deployment that takes 5 to 10 minutes is reported as failed. If requests hang instead, each attempt can take up to 15 s, so the limit becomes about 15 minutes.
   - Probe: the step's script, extracted from the workflow and run unchanged against a local server that answers version `OLD` and would switch to `NEW` at 7 minutes, with `GITHUB_SHA=NEW`. Returned: `The test address does not run this commit. site: OLD, API: OLD`, `exit 1 after 301s`.
2. **A later run on `main` can cancel an earlier one that is waiting (criterion 12: "a run on `main` SHALL never be cancelled by a later one").** `cancel-in-progress` is false on `main`, which protects only the run in progress. With GitHub's default `queue: single`, a new run cancels the pending one in the same group. With three merges in quick succession, the second is cancelled: no checks, no images for that commit (criterion 1). The third still contains its changes.
   - Evidence: GitHub's documentation, not a live run, because this review may change nothing on GitHub. https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency : "any existing `pending` job or workflow in the same concurrency group will be canceled". The same page gives `queue: max`, which keeps up to 100 pending.

No capture tables: the plan cites no capture, there is no `captures/` folder, and the change draws no screen.

## Checked and right

- Criterion 8, on a throwaway Postgres 16: two APIs started together applied each file once; a failing migration stopped the API with an error before it listened; without `DATABASE_URL` it starts.
- Criteria 9 and 11, same database, source table created from the migration at `eaa6e6c`: two copies at once of 300 contacts added 300 and 0; dates matched to the microsecond (same checksum); a deleted contact did not return and one late contact was added; swapped databases, the same database twice and an unprepared target were refused; only counts were printed. Criterion 10 (failure midway) was read in the code, not run.
- Criteria 6 and 7, built site: both headers on pages, redirect, 404 and files with `SITE_ENV=test`, neither when unset; in Chromium all four pages ran React with no broken image, and the Google tag was blocked.
- Criterion 12, order step: an older commit is not deployed when a newer one answers.
- Criterion 3, read from Coolify without changes: project `Romantize`, environment `teste`, two applications with health checks on and limits of 512 MB and 256 MB, a separate database with 512 MB, not public. `SITE_ENV` and `DATABASE_URL` exist; their values were not read.
- Criteria 1 and 4, read in the workflow: publishing needs both check jobs and a push to `main`, and names only the two test applications.

## Notes

- Not verified: publication, deployment, `/api` prefix kept by Coolify, and a contact stored at the test address. Coolify shows no deployment and both applications stopped; this waits for the two credentials in the plan's open questions.
- The token's limit to the `teste` environment depends on how Renato creates it; the repository cannot enforce it.
- The order step asks only the API. If a newer version runs but its API does not answer at that moment, a re-run of an older commit deploys (script probe with no server: `deploy=yes`).
- The `main` image tag is pushed only in the deploy step, so without `COOLIFY_TOKEN` a commit is published under its own tag only (criterion 1 says both).
- With `DATABASE_URL` set and the database unreachable, the API now exits at start; before, it started and answered `/api/health`.
- A database that already has `natal_contacts` but no `schema_migrations`, such as an old local `docker compose` one, makes the API stop with "already exists"; `docs/development.md` does not say to recreate it.
- A `304` answer carries no `X-Version`, `X-Robots-Tag` or policy, though the plan says every site answer has `X-Version`; the browser keeps the cached page's headers.
