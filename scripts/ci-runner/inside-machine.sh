#!/usr/bin/env bash
# Runs as root inside the machine, sent by create.sh. Installs Docker and GitHub's runner. Safe to repeat.
set -euo pipefail

MACHINE=$1
# A job starts only with this much memory free, in MB, among all of OrbStack's machines.
FREE=$2

# The runner updates itself after this first version.
VERSION=2.339.1
SHA256=e281e58381a03c67a5f4387b0323ac57c879e24872a46e14570b1ef0690f49d0
HOME_DIR=/home/runner/actions-runner

# The machine gets an IPv6 address that leads nowhere, and Playwright's download waits for it until it gives up.
echo 'net.ipv6.conf.all.disable_ipv6=1' > /etc/sysctl.d/90-no-ipv6.conf
sysctl --quiet --load /etc/sysctl.d/90-no-ipv6.conf

# OrbStack's isolation still lets the machine reach the Mac by its address in the house, the house's
# other devices, and OrbStack's other machines. This leaves only the internet, for the jobs and their containers.
cat > /etc/block-local-network.nft <<'NFT'
table inet block_local_network
delete table inet block_local_network
table inet block_local_network {
  chain leaving {
    oifname != "eth0" return
    ct state established,related accept
    ip daddr 0.250.250.200 meta l4proto { tcp, udp } th dport 53 accept
    udp dport 67 accept
    ip daddr { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4 } reject
    meta nfproto ipv6 reject
  }
  chain output { type filter hook output priority -10; jump leaving; }
  chain forward { type filter hook forward priority -10; jump leaving; }
}
NFT
cat > /etc/systemd/system/block-local-network.service <<'UNIT'
[Unit]
Description=Keep the jobs away from the Mac, its network and the other machines
Before=network-pre.target docker.service
Wants=network-pre.target
DefaultDependencies=no
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/block-local-network.nft
[Install]
WantedBy=multi-user.target
UNIT

# When a test runs out of memory, only that test fails: the runner stays, or comes back. When all of
# OrbStack runs out, the kernel ends a job of this repository before one of the other project.
unit=/etc/systemd/system/actions.runner.renatodts-romantize.$MACHINE.service.d
mkdir -p "$unit"
cat > "$unit/survive.conf" <<'UNIT'
[Service]
OOMPolicy=continue
Restart=always
RestartSec=10
OOMScoreAdjust=900
UNIT

export DEBIAN_FRONTEND=noninteractive
# A job that installs packages waits for the system's own updates instead of failing.
echo 'DPkg::Lock::Timeout "300";' > /etc/apt/apt.conf.d/90wait-for-lock
apt-get update -q
apt-get install -qy ca-certificates curl git jq unzip nftables docker.io docker-buildx docker-compose-v2
systemctl daemon-reload
systemctl enable block-local-network
systemctl restart block-local-network
# Docker's newer image store cannot build inside an isolated machine: "operation not permitted".
echo '{ "features": { "containerd-snapshotter": false } }' > /etc/docker/daemon.json
systemctl enable docker
systemctl restart docker
usermod -aG docker runner

install -d -o runner -g runner "$HOME_DIR"
if [ ! -x "$HOME_DIR/config.sh" ]; then
  file=$(mktemp)
  curl --fail --silent --show-error --location --output "$file" \
    "https://github.com/actions/runner/releases/download/v$VERSION/actions-runner-linux-arm64-$VERSION.tar.gz"
  echo "$SHA256  $file" | sha256sum --check
  chmod 644 "$file"
  runuser -u runner -- tar xzf "$file" -C "$HOME_DIR"
  rm "$file"
  "$HOME_DIR/bin/installdependencies.sh"
fi

# GitHub's machines are new for each job. This one is kept, so what a job leaves in Docker is
# removed before the next: a container would hold its port, a volume its data, and a login its token.
cat > /usr/local/bin/clean-docker.sh <<'CLEAN'
#!/usr/bin/env bash
docker ps --all --quiet | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
docker volume prune --all --force >/dev/null
docker network prune --force >/dev/null
docker image prune --all --force --filter until=168h >/dev/null
docker builder prune --all --force --filter until=168h >/dev/null
rm -f "$HOME/.docker/config.json"
exit 0
CLEAN
chmod 755 /usr/local/bin/clean-docker.sh
# The memory seen here is the one that all of OrbStack's machines share, so a job waits for the other
# project's to end, without asking that project anything. It gives up after an hour rather than take its memory.
cat > /usr/local/bin/before-job.sh <<WAIT
#!/usr/bin/env bash
/usr/local/bin/clean-docker.sh
calm=0
for ((i = 0; i < 360; i++)); do
  free=\$(awk '/^MemAvailable/ { print int(\$2 / 1024) }' /proc/meminfo)
  if ((free >= $FREE)); then ((++calm >= 3)) && exit 0; else calm=0; fi
  ((i % 6)) || echo "\$free MB free on the Mac mini, and this job waits for $FREE"
  sleep 10
done
echo "::error::The Mac mini had no memory for this job in an hour. Run it again when the other project's jobs end"
exit 1
WAIT
chmod 755 /usr/local/bin/before-job.sh
cat > "$HOME_DIR/.env" <<'ENV'
LANG=C.UTF-8
PIPELINE_JOB_OOMSCOREADJ=900
ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/bin/before-job.sh
ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/bin/clean-docker.sh
ENV
chown runner:runner "$HOME_DIR/.env"
# A runner that is already registered reads the lines above only when it starts.
systemctl try-restart "actions.runner.renatodts-romantize.$MACHINE.service" 2>/dev/null || true
