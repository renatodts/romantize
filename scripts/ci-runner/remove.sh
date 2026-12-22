#!/usr/bin/env bash
# Takes this repository's two runners out of GitHub and erases their containers from the server.
# First return `runs-on` to ubuntu-latest in .github/workflows/ci.yml, or its jobs wait and are canceled.
set -euo pipefail

REPOSITORY=renatodts/romantize
SERVER=${1:-home-server}

# In a variable first: a failure inside the "for" would not stop the script before the containers are erased.
ids=$(gh api "repos/$REPOSITORY/actions/runners" --jq '.runners[] | select(.name | startswith("romantize-")) | .id')
for id in $ids; do
  gh api --method DELETE "repos/$REPOSITORY/actions/runners/$id"
done
# The folder has what is needed to try again, and the rules keep the containers isolated: both go last.
ssh -t "$SERVER" 'sudo bash -c "
  set -e
  cd /opt/romantize-runners
  docker compose down --volumes --rmi all
  systemctl disable --now romantize-runners romantize-runners-network
  nft delete table inet romantize_runners || true
  rm -rf /opt/romantize-runners /etc/systemd/system/romantize-runners*.service
  systemctl daemon-reload
"'
echo "Removed from GitHub and from $SERVER."
