verified_sha: 270fee27d12cb389e942ed46b8b15ef0a1a53fbb

# Review: install tlc-spec-lean

**Verdict: does what the request asks. No findings to fix.**

| Request | Built | Result |
| --- | --- | --- |
| Always use TLC Spec Lean to create and edit project files | `AGENTS.md`, "Required before any file change": load it before creating or editing any file, for every task | met |
| Install it in the project | `.agents/skills/tlc-spec-lean/`, linked from `.claude/skills/`. `diff -r` against the upstream clone (790fa0e) shows no difference through either path. The skill's `selftest.py`, run through the link in a scratch copy, passes | met |
| If a task does not need it, let it say so | The skill's own rules decide, the agent does not skip it on its own judgment, and it tells the owner which rule applied | met |
| Put it in `AGENTS.md`, in English | Yes, in English; the change only adds lines | met |

Existing repository rules are kept: the page reading order, `landing-page-factory`, the language rules and the page boundaries are unchanged. `scripts/publish-site.sh` copies pages only, so the skill is not published.

## Findings

None.

## Notes

- `check_commit.py --message "fix(natal): adjust copy"` passes (exit 0) but also says the older `natal-2026-reading` feature still owes a review. That feature was verified under a different skill (`verification.md`) and its plan has no `Review` or `Fix pass` line, so the reminder will appear on every commit and could prompt an unneeded review.
- Commit 270fee2 carries a `Co-Authored-By` trailer. The installed skill's `check_commit.py` rejects that message (exit 1) unless the repo asks for trailers; `AGENTS.md` does not say, and no earlier commit has one. The session's attribution setting asks for it, so the two will conflict on each commit until the owner chooses.
- "Deixe ela falar" is read as "let the skill say so, and tell the owner"; the wording is loose, but `AGENTS.md` covers the reasonable readings.
- `AGENTS.md` requires `landing-page-factory`, which is not in the repository; this predates the change.
- `.claude/skills/tlc-spec-lean` is a symlink; a Windows checkout without symlink support gets a text file there instead. `AGENTS.md` names the real path.
