#!/usr/bin/env bash
# Creates a Linux machine for this repository's jobs, on a Mac with OrbStack: "checks" runs the tests of
# every pull request, and "publish" holds the secrets of the test address and runs only what is on main.
# It touches no other machine. See "The runner on the Mac mini" in docs/development.md.
set -euo pipefail

# The browser tests need the 3 GB: with 2.5 GB they fail.
case "${1:-}" in
  checks) MACHINE=romantize-ci MEMORY=3G DISK=25G FREE=2500 ;;
  publish) MACHINE=romantize-deploy MEMORY=1536M DISK=15G FREE=2000 ;;
  *) echo "Say which machine: $0 checks | publish" >&2; exit 1 ;;
esac

if orb info "$MACHINE" >/dev/null 2>&1; then
  echo "$MACHINE already exists: only its programs are checked"
else
  # Isolated: no files, commands, or SSH agent of the Mac. Network isolated: no Mac, and no other machine.
  orb create --isolated --isolate-network --cpus 4 --memory "$MEMORY" --disk "$DISK" \
    --user runner ubuntu:noble "$MACHINE"
fi
orb -m "$MACHINE" -u root bash -s -- "$MACHINE" "$FREE" < "$(dirname "$0")/inside-machine.sh"
echo "Ready. Now register it: scripts/ci-runner/register.sh $1"
