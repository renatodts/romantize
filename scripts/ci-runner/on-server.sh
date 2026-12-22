#!/usr/bin/env bash
# Runs as root on the server, sent by install.sh. Builds and starts the two runners of compose.yaml with the
# server's Docker, closes their network, and registers them. Besides that, it installs nftables if it is missing.
# Safe to repeat, but a job that is running fails.
set -euo pipefail

SENT=$1
FOLDER=/opt/romantize-runners

command -v docker >/dev/null && docker compose version >/dev/null || { echo "Docker with Compose is missing" >&2; exit 1; }
command -v nft >/dev/null || DEBIAN_FRONTEND=noninteractive apt-get install -qy nftables

install -d -m 755 "$FOLDER"
install -m 644 "$SENT"/{compose.yaml,Dockerfile,docker.Dockerfile,clean-docker.sh} "$FOLDER/"

# The runners reach the internet only: not the server, its networks (Tailscale too), or each other. The rules
# are on the server, where a job cannot change them. They are in a table of their own, apart from Docker's.
cat > "$FOLDER/network.nft" <<'NFT'
table inet romantize_runners
delete table inet romantize_runners
table inet romantize_runners {
  chain input {
    type filter hook input priority -10;
    iifname != { "romantize-ci", "romantize-dep" } accept
    ct state established,related accept
    reject
  }
  chain forward {
    type filter hook forward priority -10;
    iifname != { "romantize-ci", "romantize-dep" } accept
    ct state established,related accept
    ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4 } reject
    meta nfproto ipv6 reject
  }
}
NFT
cat > /etc/systemd/system/romantize-runners-network.service <<UNIT
[Unit]
Description=Network rules of the Romantize runners
Before=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$(command -v nft) -f $FOLDER/network.nft
[Install]
WantedBy=multi-user.target
UNIT
# At boot the runners start here and not by Docker itself: never without the rules above, and each one after
# its own Docker, whose network it shares.
cat > /etc/systemd/system/romantize-runners.service <<UNIT
[Unit]
Description=Romantize runners
Requires=docker.service romantize-runners-network.service
After=docker.service romantize-runners-network.service
[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=$FOLDER
ExecStart=$(command -v docker) compose up --detach
ExecStop=$(command -v docker) compose stop
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable romantize-runners-network romantize-runners
systemctl restart romantize-runners-network

cd "$FOLDER"
docker compose build --pull ci ci-docker
docker compose up --detach ci-docker deploy-docker
for pair in ci:romantize-ci deploy:romantize-deploy; do
  service=${pair%%:*}
  docker compose stop "$service"
  docker compose run --rm -T --no-deps --entrypoint bash "$service" -c '
    set -euo pipefail
    read -r ACTIONS_RUNNER_INPUT_TOKEN
    export ACTIONS_RUNNER_INPUT_TOKEN
    # config.sh refuses to write over a registration, even one that GitHub forgot.
    [ ! -f .runner ] || ./config.sh remove --local
    ./config.sh --unattended --replace --url https://github.com/renatodts/romantize --name "$1" --labels "$1"
  ' _ "${pair#*:}" < "$SENT/token"
done
systemctl restart romantize-runners
docker compose ps
