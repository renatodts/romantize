#!/usr/bin/env bash
# Creates this repository's two runners on a server, or repairs them, and connects them to GitHub.
# Run it on a computer with your gh login and SSH access to the server. The server asks for your sudo
# password, in this terminal. See "The runners on the owner's PC" in docs/development.md.
set -euo pipefail

REPOSITORY=renatodts/romantize
SERVER=${1:-home-server}
HERE=$(cd "$(dirname "$0")" && pwd)

if [ "$(gh api "repos/$REPOSITORY" --jq .private)" != true ]; then
  echo "$REPOSITORY is not private: anyone could run code on the server with a pull request. Nothing was done." >&2
  exit 1
fi

folder=$(ssh "$SERVER" 'mktemp -d')
trap 'ssh "$SERVER" "rm -rf \"$folder\""' EXIT
scp -q "$HERE"/{on-server.sh,compose.yaml,Dockerfile,docker.Dockerfile,clean-docker.sh} "$SERVER:$folder/"
# The registration token goes straight from GitHub to a file that only you can read on the server, erased at
# the end. It is never printed, and is worth nothing after an hour. The gh login never leaves this computer.
gh api --method POST "repos/$REPOSITORY/actions/runners/registration-token" --jq .token |
  ssh "$SERVER" "umask 077 && cat > '$folder/token'"
ssh -t "$SERVER" "sudo bash '$folder/on-server.sh' '$folder'"
echo "Connected. See them at https://github.com/$REPOSITORY/settings/actions/runners"
