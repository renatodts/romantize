#!/usr/bin/env bash
# Connects a machine, "checks" or "publish", to this repository, with the gh login of whoever runs it on the Mac.
# The registration token goes straight from GitHub to the machine: it is never printed or saved
# on the Mac, and is worth nothing after an hour. The gh login itself never enters the machine.
set -euo pipefail

REPOSITORY=renatodts/romantize
case "${1:-}" in
  checks) MACHINE=romantize-ci ;;
  publish) MACHINE=romantize-deploy ;;
  *) echo "Say which machine: $0 checks | publish" >&2; exit 1 ;;
esac

if [ "$(gh api "repos/$REPOSITORY" --jq .private)" != true ]; then
  echo "$REPOSITORY is not private: anyone could run code here with a pull request. Nothing was done." >&2
  exit 1
fi

gh api --method POST "repos/$REPOSITORY/actions/runners/registration-token" --jq .token |
  orb -m "$MACHINE" -u runner bash -c '
    set -euo pipefail
    cd ~/actions-runner
    read -r ACTIONS_RUNNER_INPUT_TOKEN
    export ACTIONS_RUNNER_INPUT_TOKEN
    # A registration that GitHub forgot is still written here, and config.sh refuses to write over it.
    if [ -f .runner ]; then
      [ ! -f .service ] || sudo ./svc.sh uninstall
      ./config.sh remove --local
    fi
    ./config.sh --unattended --replace --url "https://github.com/$1" --name "$2" --labels "$2"
    unset ACTIONS_RUNNER_INPUT_TOKEN
    [ -f .service ] || sudo ./svc.sh install runner
    sudo ./svc.sh start
  ' _ "$REPOSITORY" "$MACHINE"
echo "Connected. See it at https://github.com/$REPOSITORY/settings/actions/runners"
