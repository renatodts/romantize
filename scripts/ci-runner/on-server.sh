#!/usr/bin/env bash
# Runs as root on the server, sent by install.sh. Creates two isolated Linux containers with Incus: one runs
# the tests of every pull request, and the other publishes and holds the secrets of the test address.
# It touches nothing else on the server. Safe to repeat.
set -euo pipefail

FOLDER=$1
BRIDGE=romantizebr0

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -qy incus btrfs-progs nftables iptables

# The range of users that the containers are given, none of which exists on the server.
if ! grep -q '^root:' /etc/subuid || ! grep -q '^root:' /etc/subgid; then
  usermod --add-subuids 1000000-1000999999 --add-subgids 1000000-1000999999 root
  systemctl restart incus
fi

incus storage show romantize >/dev/null 2>&1 || incus storage create romantize btrfs size=80GiB
incus network show "$BRIDGE" >/dev/null 2>&1 ||
  incus network create "$BRIDGE" ipv4.address=10.87.23.1/24 ipv4.nat=true ipv6.address=none

# The containers reach the internet only: not the server, its networks (Tailscale too), or each other. The rules
# are on the server, where a job cannot change them.
cat > /etc/romantize-runners.nft <<NFT
table inet romantize_runners
delete table inet romantize_runners
table inet romantize_runners {
  chain input {
    type filter hook input priority -10;
    iifname != "$BRIDGE" accept
    ct state established,related accept
    udp dport { 53, 67 } accept
    tcp dport 53 accept
    reject
  }
  chain forward {
    type filter hook forward priority -10;
    iifname != "$BRIDGE" accept
    ct state established,related accept
    ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4 } reject
    meta nfproto ipv6 reject
  }
}
NFT
# Docker on the server drops what it does not know, so the containers' traffic is named to it.
cat > /usr/local/sbin/romantize-runners-network <<NET
#!/usr/bin/env bash
set -e
nft -f /etc/romantize-runners.nft
if iptables -nL DOCKER-USER >/dev/null 2>&1; then
  iptables -C DOCKER-USER -i $BRIDGE -j ACCEPT 2>/dev/null || iptables -I DOCKER-USER -i $BRIDGE -j ACCEPT
  iptables -C DOCKER-USER -o $BRIDGE -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT 2>/dev/null ||
    iptables -I DOCKER-USER -o $BRIDGE -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
fi
NET
chmod 755 /usr/local/sbin/romantize-runners-network
cat > /etc/systemd/system/romantize-runners-network.service <<UNIT
[Unit]
Description=Network rules of the Romantize runners
After=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/romantize-runners-network
[Install]
WantedBy=multi-user.target docker.service
UNIT
systemctl daemon-reload
systemctl enable romantize-runners-network
systemctl restart romantize-runners-network

machine() {
  local name=$1 memory=$2 cpus=$3 disk=$4
  incus profile show "$name" >/dev/null 2>&1 || incus profile create "$name"
  # Unprivileged: root inside it is nobody on the server. Nesting is what Docker needs.
  incus profile edit "$name" <<PROFILE
config:
  boot.autostart: "true"
  limits.cpu: "$cpus"
  limits.memory: $memory
  security.nesting: "true"
  security.syscalls.intercept.mknod: "true"
  security.syscalls.intercept.setxattr: "true"
devices:
  root: { type: disk, path: /, pool: romantize, size: $disk }
  eth0: { type: nic, name: eth0, network: $BRIDGE, security.port_isolation: "true" }
PROFILE
  if ! incus info "$name" >/dev/null 2>&1; then
    incus launch images:ubuntu/noble "$name" --profile "$name"
  fi
  for _ in $(seq 60); do
    incus exec "$name" -- getent hosts github.com >/dev/null 2>&1 && break
    sleep 1
  done
  incus file push --quiet --mode 755 "$FOLDER/inside-machine.sh" "$name/root/inside-machine.sh"
  incus exec "$name" -- /root/inside-machine.sh "$name" < /dev/null
  incus exec "$name" -- runuser -u runner -- env HOME=/home/runner bash -c '
    set -euo pipefail
    cd ~/actions-runner
    read -r ACTIONS_RUNNER_INPUT_TOKEN
    export ACTIONS_RUNNER_INPUT_TOKEN
    # config.sh refuses to write over a registration, even one that GitHub forgot.
    if [ -f .runner ]; then
      [ ! -f .service ] || sudo ./svc.sh uninstall
      ./config.sh remove --local
    fi
    ./config.sh --unattended --replace --url https://github.com/renatodts/romantize --name "$1" --labels "$1"
    unset ACTIONS_RUNNER_INPUT_TOKEN
    sudo ./svc.sh install runner
    sudo ./svc.sh start
  ' _ "$name" < "$FOLDER/token"
}

machine romantize-ci 6GiB 8 40GiB
machine romantize-deploy 3GiB 4 25GiB
rm -f "$FOLDER/token"
incus list romantize
