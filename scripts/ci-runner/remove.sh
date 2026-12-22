#!/usr/bin/env bash
# Takes a runner, "checks" or "publish", out of GitHub and erases its machine. It touches no other machine.
# First return `runs-on` to ubuntu-latest in .github/workflows/ci.yml, or its jobs wait and are canceled.
set -euo pipefail

REPOSITORY=renatodts/romantize
case "${1:-}" in
  checks) MACHINE=romantize-ci ;;
  publish) MACHINE=romantize-deploy ;;
  *) echo "Say which machine: $0 checks | publish" >&2; exit 1 ;;
esac

# In a variable first: a failure inside the "for" would not stop the script before the machine is erased.
ids=$(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$MACHINE\") | .id")
for id in $ids; do
  gh api --method DELETE "repos/$REPOSITORY/actions/runners/$id"
done
orb delete "$MACHINE"
