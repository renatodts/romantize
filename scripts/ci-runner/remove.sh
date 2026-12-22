#!/usr/bin/env bash
# Takes the runner out of GitHub and erases its machine. It touches no other machine.
# First return `runs-on` to ubuntu-latest in .github/workflows/ci.yml, or the checks wait forever.
set -euo pipefail

REPOSITORY=renatodts/romantize
MACHINE=romantize-ci

# In a variable first: a failure inside the "for" would not stop the script before the machine is erased.
ids=$(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$MACHINE\") | .id")
for id in $ids; do
  gh api --method DELETE "repos/$REPOSITORY/actions/runners/$id"
done
orb delete "$MACHINE"
