# Continuous deployment to Coolify, test address

**Approved**: 2026-12-21 - user: "Quero que você assuma esse projeto como a minha software factory. Só me chame quando precisar resolver questões que você não pode ser proativo por motivos importantes." (standing mandate, given before this plan was written; he has not read this plan. It does not cover the live site, the domain, credentials or spending)
**Settled mid-build:** the deploy token's name - Renato, 2026-12-21: "aDICIONEI COMO DEVOPS_TOKEN"; asked whether the server's `ghcr.io` login was done too: "sim"
**Review:** sent at 18ef3f0
**Fix pass:** done - the wait lasts 10 minutes by the clock, and each run on `main` stands alone while the publish jobs queue without being dropped (`.github/workflows/ci.yml`)
**Break the plan:** round 1 - critical: 2, high: 5 - swapped addresses could write to the Netlify database (criterion 11: the target must be a database this API prepared); a contact deleted here came back on the second copy (door 3, criterion 9); Coolify does not wait for a healthy container unless its own check is on (criterion 3); two copies at once duplicated rows (criterion 9); a run on `main` could be cancelled while publishing, or an old one re-run (criteria 2, 12); the deploy token would reach production (limited to the `teste` environment); credentials were not listed as pending (Open questions)

## Problem

Nothing publishes this repository: since 2026-12-21 a merge reaches no address, so the React site can only be seen by running it locally. romantize.com still runs the old pages on Netlify, and the Natal contacts live in a Netlify database that the new API cannot read. The source gives no number for the cost.

When this ships, each change merged to `main` is running at a test address on Renato's Coolify server a few minutes later, with its own database, and the saved Natal contacts can be copied to a new database with one command. romantize.com does not change.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| romantize.com, its domain or its database change without Renato's word | the workflow knows only the two test applications, its token reaches only the `teste` environment, and the copy opens its source read-only and refuses a target this API did not prepare | 4, 11 |
| A contact is lost, copied twice, or brought back after being deleted | the copy runs in one transaction under a lock, and records the source id of each copied contact (door 3) | 9, 10 |
| A visit to the test address counts as a real visit, or a search engine lists it | the site server blocks the Google tag and sends `noindex` when `SITE_ENV=test` | 6 |
| The real site ends up without its Google tag, or hidden from search | the restriction exists only for the exact value `test`; unset means the real site | 7 |
| A change that fails its tests is published | the publish job needs the check and container jobs | 1 |
| A broken version replaces a working one | the API stops before listening when a migration fails, and Coolify's own health check is on, so it keeps the old container until the new one is healthy | 3, 8 |
| The server's disk fills with builds | images are built on GitHub; the server only downloads them | 1 |
| The other project on the server is stopped or starved | separate Coolify project, memory limits on each container, a deploy token limited to Romantize's `teste` environment | 3 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Redeploying a Docker Image application pulls the image now under the same tag | doc | https://coolify.io/docs/applications/deployments/docker-image |
| `POST /api/v1/deploy?uuid=<a>,<b>` with a Bearer token queues a deployment, and an accepted request does not prove the result is healthy | doc | https://coolify.io/docs/core/automation/deploy-webhooks |
| A `deploy` token can be limited to one environment | doc | https://coolify.io/docs/core/security/credentials/api-tokens |
| Without a health check set in Coolify, a Docker Image application is taken as healthy as soon as it starts; the image's own check does not count | doc | source of Coolify 4.7.13, `ApplicationDeploymentJob.php`, read on 2026-12-21 |
| Coolify removes a path prefix before the application sees it, unless set to keep it | doc | https://coolify.io/docs/core/networking/domains ; checked on the test address after the first deploy |
| Generated `sslip.io` addresses answer only on `http` | doc | https://coolify.io/docs/core/networking/domains |
| A workflow's own token can publish images of its repository; downloading a private one elsewhere needs a classic token with `read:packages` | doc | https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry |
| The container registry is free, with a month's notice before that changes | doc | https://docs.github.com/en/billing/concepts/product-billing/github-packages |

## Shape

This reuses the two container images and the CI of stage 1. The rules that change an outcome (which migration runs, which contact is copied, what the test address blocks) run in `apps/api` and `apps/web/server`, covered by Vitest.

1. a push to `main` -> `CI` workflow (exists) - runs the checks and the container test
2. publish job (new) - builds both images with the commit in them, pushes them to `ghcr.io` (door 1)
3. the same job asks Coolify to deploy the two test applications, then waits for both to report the commit
4. `apps/api` (exists) starts - applies pending migrations (door 2), then listens
5. `apps/web` (exists) starts - with `SITE_ENV=test`, blocks the Google tag and asks not to be indexed
6. by hand, before and after a domain switch: copy command (new) - reads `natal_contacts` from a source database, adds the ones never copied (door 3)

```mermaid
flowchart LR
    G[1 push to main] --> P[2 publish images]
    P --> R[(ghcr.io)]
    P -->|3 deploy| C[Coolify]
    C -->|pulls| R
    C --> A[4 api]
    C --> W[5 web]
    A --> T[(natal_contacts)]
    N[(Netlify database)] -->|6 copy| T
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none - no term changes meaning |
| stored data | a new database gets its tables from the API at start; no existing database is touched |
| readers | none - no screen reads the data |
| shared code | `GET /api/health` gains `version` - callers (`grep -rn "api/health"`): `apps/api/Dockerfile` (status only), `apps/api/src/app.test.ts`; `compose.yaml` stops mounting the migrations |

```mermaid
erDiagram
    NatalContact
    SchemaMigration
    NatalContactCopy
```

New: `SchemaMigration`, `NatalContactCopy`. One-way constraints: the migration name unique (door 2), the source id unique (door 3).

States: none - a contact is only added.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /api/health` | nothing | `{ "status": "ok", "version": "<commit>" }` | `200` | anyone |

Every site answer carries `X-Version: <commit>`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Image names and tags | `ghcr.io/renatodts/romantize-web` and `ghcr.io/renatodts/romantize-api`, private, tagged with the full commit and with `main` | building on the server - its disk filled from other builds on 2026-12-21, and the approved plan rules it out |
| 2. Migration record | table `schema_migrations (name text PRIMARY KEY, applied_at timestamptz)`, one row per file name; the API applies missing files in name order when it starts | a Coolify pre-deployment command - it is not documented for Docker Image applications |
| 3. Copy record | table `natal_contact_copies (source_id bigint PRIMARY KEY, copied_at timestamptz)`, the contact's id in the Netlify database; the row stays when the contact is deleted | comparing the contacts themselves - a deleted contact would come back on the next run |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A merge reaches the test address (P1)

**Acceptance Criteria**

1. WHEN a commit reaches `main` and every check passes THEN the system SHALL publish both images tagged with the commit and `main`; IF a check fails THEN it SHALL publish nothing
   - a pull request → checks only, nothing published
2. WHEN the images are published THEN the workflow SHALL deploy the two test applications and pass only after the site and the API both answer with that commit; IF they do not within 10 minutes THEN it SHALL fail
3. The test applications SHALL be in the Coolify project `Romantize`, environment `teste`, with a memory limit, Coolify's own health check and their own database
4. The workflow SHALL name no address, application or database other than the test ones
5. WHEN a new version is deployed THEN the test address SHALL serve the four pages, their images and `/api/health`, and store a contact in the test database
6. WHERE `SITE_ENV` is `test` the site SHALL send `X-Robots-Tag: noindex, nofollow` and a policy that stops the browser from loading `googletagmanager.com`, with the pages still working
7. IF `SITE_ENV` is unset or anything else THEN the site SHALL send neither

12. IF a newer commit already runs at the test address THEN an older run SHALL deploy nothing; a run on `main` SHALL never be cancelled by a later one

### S2: The database prepares itself (P1)

**Acceptance Criteria**

8. WHEN the API starts with a `DATABASE_URL` THEN it SHALL apply each migration not yet recorded, once, in name order, before it listens; IF one fails THEN it SHALL apply none of them and exit with an error
   - empty database → tables created; second start → nothing runs; two copies starting together → each file runs once; no `DATABASE_URL` → the API starts, as today

### S3: Copy the Natal contacts (P1)

**Acceptance Criteria**

9. WHEN the copy command runs with `SOURCE_DATABASE_URL` and `DATABASE_URL` THEN it SHALL add every contact of the source that the target does not have, keeping its date to the microsecond, and leave the target's own contacts alone
   - run twice → the second adds 0; new contacts in the target after a switch, then a second run → only the source's late contacts are added; a copied contact deleted in the target → not added again; two copies at once → each contact once
10. IF the copy fails midway THEN it SHALL add nothing
11. The copy SHALL not be able to write to the source, SHALL refuse swapped databases, and SHALL print counts only, never a contact

## Out of scope

| Excluded | Why |
| --- | --- |
| Switching romantize.com to the server | needs Renato's word; recommended after Natal, when the QR codes are used less |
| The production environment and its deployment | set up with the switch, from images already tested |
| Running the copy against the Netlify database | needs access that only Renato can give; it runs before and after the switch |
| External backups | needs a storage account, listed in the progress panel |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Images are built on GitHub and only run on the server | as written | approved with the architecture document | y |

**Open questions:** none - Renato created the two credentials: the server's login to `ghcr.io` (`read:packages`) and the `DEVOPS_TOKEN` secret (`deploy`, `teste` only). The `ghcr.io` login was checked on Coolify on 2026-12-21.

## Answers

- Q1 Where to publish: "vamos configurar um CD. novo depois no meu servidor" - criteria 1-5
- Q2 Hosting: "para hospedar podemos usar o devops.criadordetecnologia.com.br, um servidor VPS meu baseado em Coolify / Docker" - criterion 3

## Differences from the source

None - the product matches the source

## Sources

- [Loja Romantize: arquitetura e plano](https://claude.ai/artifact/W15ykqRKbuqMLVdBVaUigH) - binding - hosting rules and what stage 2 covers
