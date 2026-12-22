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
ssh -t "$SERVER" 'sudo bash -c "
  incus delete --force romantize-ci romantize-deploy
  incus profile delete romantize-ci
  incus profile delete romantize-deploy
  systemctl disable --now romantize-runners-network
  nft delete table inet romantize_runners
  iptables -D DOCKER-USER -i romantizebr0 -j ACCEPT
  iptables -D DOCKER-USER -o romantizebr0 -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
  rm -f /etc/romantize-runners.nft /usr/local/sbin/romantize-runners-network /etc/systemd/system/romantize-runners-network.service
  incus network delete romantizebr0
  incus storage delete romantize
"'
