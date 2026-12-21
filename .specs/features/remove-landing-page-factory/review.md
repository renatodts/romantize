verified_sha: c28ecce4b565b3101e4724b864f6b608fc4ddd8e

# Review: remove landing-page-factory

**Verdict: pass.** The change does what the request asks.

- "Não precisa": nothing was added in the skill's place.
- "Remova ela por enquanto": every requirement to use `landing-page-factory` is gone from `AGENTS.md` (three places), `docs/pages.md` and `docs/netlify.md`. A repository-wide search finds the skill's name only in the earlier review record.
- Rules kept: mandatory reading of both docs before creating, editing or analyzing a page; `netlify.toml` in the same change; the primary call to action from the brief; the `tlc-spec-lean` section, whose skill is still installed and linked.

## Findings

None.

## Notes

- `.specs/features/install-tlc-spec-lean/review.md` still names the skill; it is a dated record, not a rule, so leaving it is right.
- The `AGENTS.md` heading "Landing Page Factory" stays; it titles the repository and does not require the skill.
- "Por enquanto" (for now) is recorded nowhere in the docs; the commit message says the skill was lost, and the removed text can be recovered from git history.
