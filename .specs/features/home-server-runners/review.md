verified_sha: 2f0bfb257a2558be10c48fe3ff5fb18c8cf8df62

**Verdict:** the runners do what the request asks: private repository, own labels, no root, no access to the PC's files or network, enabled at boot, and the full test suite passes on them. One problem was confirmed, in removal: fix it before merging. The recovery case in the first note is the one most worth testing on the PC.

| Request | Built |
| --- | --- |
| 1. What each job needs | Done: table in `docs/development.md` |
| 2. Private repository | `PRIVATE` on GitHub; `install.sh` stops unless the API answers `true` |
| 3. New, isolated, only for this repository | Containers, as the owner later allowed ("pode rodar com docker"). Run 51076536029, on `romantize-deploy`: uid 20001, no capabilities, no sudo, no Docker socket, no PC folder mounted; the router, other house addresses, the PC and its Tailscale address blocked, from the job and from a container it started; GitHub open. The script does not check memory or disk; the PC has 772 GB and about 6 GB of memory free with the runners on |
| 4. Official runner, returns after a restart, own label | Both units enabled, both runners online, labels `romantize-ci` and `romantize-deploy`. No restart of the PC was tested in this review |
| 5. Registration with the `gh` login, no token shown | Done: the token goes by stdin to a 0600 file, erased on exit |
| 6 and 7. Small job, then the suite | Run 51076535670 passed: `check` 1m45s, `e2e` 2m41s, `containers` 1m11s, no out-of-memory kill. `publish` was skipped there, so it has not run on this runner. There is no pull request for this branch yet |
| 7. Production stays on GitHub | No production job exists; only the test address is published here, as the owner allowed |
| 8. On, off, remove, sleep, power off | Documented; see finding 1 and the notes |

## Findings

1. **`remove.sh` reports success when the containers were not removed, and then cannot remove them.** (`scripts/ci-runner/remove.sh`, lines 14 to 20)
   The remote commands have no `set -e`, so a failed `docker compose down` is followed by `rm -rf /opt/romantize-runners`, which erases the compose file needed to try again.
   Probe: the script with stand-ins for `gh`, `ssh`, `sudo`, `docker`, `systemctl`, `nft` and `rm`, and only the `/opt` path changed to a scratch folder.
   - `docker` answering `Cannot connect to the Docker daemon` and exit 1: the script still ran `systemctl disable`, `nft delete table` and `rm -rf` of the folder and units, and ended with `exit=0`.
   - Second run, with `docker` working and the folder gone: `cd: ... No such file or directory`, `docker` called 0 times, `exit=0`.
   - Result: containers, images and volumes (with the runners' old credentials and work files) can stay on the owner's PC while the script says nothing is wrong. The network rules are gone too, so containers that still run lose their isolation.
   - Fix: stop at the first failure of `compose down`, and erase the rules and the folder only after it succeeds.

## Notes

- Not tested, needs the PC: `ci` and `deploy` share the network of their Docker container. If only that container dies and `restart: on-failure` restarts it, the runner should stay attached to the old network, offline until `systemctl restart romantize-runners`. A pull request's job controls that Docker, and it has a 2 GB limit.
- Stopping Docker and starting it again separately (`systemctl stop docker`, then `start`) should leave the runners off until the next boot or a manual start: `Requires=` passes on the stop and the restart, and nothing passes on the start. `systemctl restart docker` is covered. Read from the units and the PC's systemd manual, not run.
- Repeating `install.sh` restarts the network unit, which by `Requires=` also stops the runners, so a job in progress fails. The script says "Safe to repeat" and the documentation does not warn.
- After a power cut, Docker may itself restart `on-failure` containers. The rules unit is only ordered before Docker, not required by it, so if the rules failed to load the containers could start without them. Not tested.
- The isolation probe finished only on `romantize-deploy`; the one on `romantize-ci` was canceled. The same rule names both bridges, and both exist on the PC. Traffic from one runner to the other was not probed.
- Limits: the four containers may use 12 GB of the PC's 15.8 GB, plus swap (`memory.swap.max` equals each memory limit). Only `ci` has a CPU limit; the Docker containers, which run the builds, have none. Processes are limited to 15712 each. Disk has no limit; build cache is removed only by age.
- `clean-docker.sh` ignores every error and always exits 0, so if the job's Docker is not ready, leftovers stay for the next job without a message.
- The documentation says what happens during sleep but no longer says that the runners reconnect after it.
- `remove.sh` leaves the `nftables` package, if `on-server.sh` installed it, and the build cache of the images.
- `on-server.sh` says that it touches nothing else on the server, but it installs `nftables` when it is missing.
- The Playwright version in the runner's Dockerfile (1.63.0) matches `package-lock.json`; it must be changed by hand, as documented.
- The files installed on the PC are identical to this commit (checksums), and the suite ran on commit e6e8250, whose workflow differs only by the extra branch in `on.push`.

## Fix pass

- Finding 1, fixed: `remove.sh` stops when the containers are not removed, and keeps the folder and the rules. With the same kind of stand-ins, a failing `docker` gives exit 1 and leaves the folder; the next run removes everything.
- Notes, documented: a repeated `install.sh` fails a running job, how to bring back a runner that stays offline, and the return after sleep. `on-server.sh` now says that it may install `nftables`.
- The other notes were left as they are.
