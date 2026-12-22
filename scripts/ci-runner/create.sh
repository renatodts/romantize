#!/usr/bin/env bash
# Creates the Linux machine that runs this repository's checks, on a Mac with OrbStack.
# It touches no other machine. See "The runner on the Mac mini" in docs/development.md.
set -euo pipefail

MACHINE=romantize-ci

if orb info "$MACHINE" >/dev/null 2>&1; then
  echo "$MACHINE already exists: only its programs are checked"
else
  # The browser tests need the 3 GB: with 2.5 GB they fail.
  # Isolated: no files, commands, or SSH agent of the Mac. Network isolated: no Mac, and no other machine.
  orb create --isolated --isolate-network --cpus 4 --memory 3G --disk 25G \
    --user runner ubuntu:noble "$MACHINE"
fi
orb -m "$MACHINE" -u root bash -s < "$(dirname "$0")/inside-machine.sh"
echo "Ready. Now register it: scripts/ci-runner/register.sh"
