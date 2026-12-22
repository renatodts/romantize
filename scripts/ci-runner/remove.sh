#!/usr/bin/env bash
# Takes the runner out of GitHub and erases its machine. It touches no other machine.
# First return `runs-on` to ubuntu-latest in .github/workflows/ci.yml, or the checks wait forever.
set -euo pipefail

REPOSITORY=renatodts/romantize
MACHINE=romantize-ci

for id in $(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$MACHINE\") | .id"); do
  gh api --method DELETE "repos/$REPOSITORY/actions/runners/$id"
done
orb delete "$MACHINE"
