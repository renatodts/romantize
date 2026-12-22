#!/usr/bin/env bash
# GitHub's machines are new for each job. These are kept, so what a job leaves in its Docker is removed
# before the next: a container would hold its port, a volume its data, and a login its token.
docker ps --all --quiet | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
docker volume prune --all --force >/dev/null
docker network prune --force >/dev/null
docker image prune --all --force --filter until=168h >/dev/null
docker builder prune --all --force --filter until=168h >/dev/null
rm -f "$HOME/.docker/config.json"
exit 0
