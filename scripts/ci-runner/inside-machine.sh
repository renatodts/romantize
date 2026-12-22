#!/usr/bin/env bash
# Runs as root inside each container, sent by on-server.sh. Installs Docker and GitHub's runner. Safe to repeat.
set -euo pipefail

MACHINE=$1

# The runner updates itself after this first version.
VERSION=2.339.1
SHA256=54f810059f43463d2caf9d57fec2fc04fab8f57fd207c6d77be57ff7f07ba11f
HOME_DIR=/home/runner/actions-runner

id runner >/dev/null 2>&1 || useradd --create-home --shell /bin/bash runner
mkdir -p /etc/sudoers.d
echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner

# When a test runs out of memory, only that test fails: the runner stays, or comes back.
unit=/etc/systemd/system/actions.runner.renatodts-romantize.$MACHINE.service.d
mkdir -p "$unit"
cat > "$unit/survive.conf" <<'UNIT'
[Service]
OOMPolicy=continue
Restart=always
RestartSec=10
UNIT

export DEBIAN_FRONTEND=noninteractive
# A job that installs packages waits for the system's own updates instead of failing.
echo 'DPkg::Lock::Timeout "300";' > /etc/apt/apt.conf.d/90wait-for-lock
apt-get update -q
apt-get install -qy ca-certificates curl git jq unzip sudo docker.io docker-buildx docker-compose-v2
systemctl daemon-reload
# Docker's newer image store cannot build inside an unprivileged container: "operation not permitted".
echo '{ "features": { "containerd-snapshotter": false } }' > /etc/docker/daemon.json
systemctl enable docker
systemctl restart docker
usermod -aG docker runner

install -d -o runner -g runner "$HOME_DIR"
if [ ! -x "$HOME_DIR/config.sh" ]; then
  file=$(mktemp)
  curl --fail --silent --show-error --location --output "$file" \
    "https://github.com/actions/runner/releases/download/v$VERSION/actions-runner-linux-x64-$VERSION.tar.gz"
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
cat > "$HOME_DIR/.env" <<'ENV'
LANG=C.UTF-8
ACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/bin/clean-docker.sh
ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/usr/local/bin/clean-docker.sh
ENV
chown runner:runner "$HOME_DIR/.env"
# A runner that is already registered reads the lines above only when it starts.
systemctl try-restart "actions.runner.renatodts-romantize.$MACHINE.service" 2>/dev/null || true
