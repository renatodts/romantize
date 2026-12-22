#!/usr/bin/env bash
# Runs as root inside the machine, sent by create.sh. Installs Docker and GitHub's runner. Safe to repeat.
set -euo pipefail

# The runner updates itself after this first version.
VERSION=2.339.1
SHA256=e281e58381a03c67a5f4387b0323ac57c879e24872a46e14570b1ef0690f49d0
HOME_DIR=/home/runner/actions-runner

# The machine gets an IPv6 address that leads nowhere, and Playwright's download waits for it until it gives up.
echo 'net.ipv6.conf.all.disable_ipv6=1' > /etc/sysctl.d/90-no-ipv6.conf
sysctl --quiet --load /etc/sysctl.d/90-no-ipv6.conf

export DEBIAN_FRONTEND=noninteractive
# A job that installs packages waits for the system's own updates instead of failing.
echo 'DPkg::Lock::Timeout "300";' > /etc/apt/apt.conf.d/90wait-for-lock
apt-get update -q
apt-get install -qy ca-certificates curl git jq unzip docker.io docker-buildx docker-compose-v2
systemctl enable --now docker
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
# removed before the next: a container would hold its port, and a volume its data.
cat > /usr/local/bin/clean-docker.sh <<'CLEAN'
#!/usr/bin/env bash
docker ps --all --quiet | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
docker volume prune --all --force >/dev/null
docker network prune --force >/dev/null
docker image prune --all --force --filter until=168h >/dev/null
docker builder prune --all --force --filter until=168h >/dev/null
exit 0
CLEAN
chmod 755 /usr/local/bin/clean-docker.sh
cat > "$HOME_DIR/.env" <<'ENV'
LANG=C.UTF-8
ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/bin/clean-docker.sh
ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/bin/clean-docker.sh
ENV
chown runner:runner "$HOME_DIR/.env"
