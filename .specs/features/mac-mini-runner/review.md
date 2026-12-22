verified_sha: 7d56b6a0cebb03223dc296c492f15a58a20971fa

**Verdict:** not ready to merge. The runner exists, is registered, and ran jobs while GitHub's paid machines refused them. But the full suite does not pass on it: `e2e` ran out of memory, that stopped the runner's service for good, and `containers` never started. Two recovery and removal paths fail, and the documentation promises a network isolation that the machine does not have.

| Request | Built |
| --- | --- |
| 1. List what each job needs | Done: table in `docs/development.md` |
| 2. Confirm the repository is private | Done: the API returns `private: true`, and `register.sh` refuses otherwise |
| 3. New isolated machine, no files, keys or logins; memory and disk checked | No Mac files seen, SSH agent off, `mac` command refused. Network: finding 3. Memory: finding 1 |
| 4. Official runner, a service that returns after a restart, exclusive label | Enabled at boot, label `romantize-ci`. It does not return after an out-of-memory kill: finding 1. No restart was tested here |
| 5. Registration script with the `gh` login, no token shown | Done. Running it a second time fails: finding 2 |
| 6. Small job first, despite the billing block | Done: run 51042120803, `own` passed on `romantize-ci`; `hosted` was refused for payments or spending limit |
| 7. Change `runs-on` by pull request, run the full suite | Not met: no pull request yet, and the suite failed (finding 1). `publish` correctly stays on `ubuntu-latest` |
| 8. Document on, off, removal, sleep and power off | Written, but wrong where findings 1 to 4 say |

## Findings

1. **`e2e` exceeds the machine's 3 GB, and one out-of-memory kill turns the runner off until a person starts it.**
   Probe: watched run 51050015659 (commit a45119d: this HEAD plus one line that makes the workflow run on that branch).
   - `check` passed. `e2e` (183 tests, `--workers=2`) logged `[WebServer] Killed` at 11:55:55Z, then `The runner has received a shutdown signal`, and failed.
   - In the machine: `Result=oom-kill`, `OOMPolicy=stop`, `Restart=no`, `ActiveState=failed`. `memory.max` and `memory.peak` are both 3221225472, so it hit the machine's own limit.
   - GitHub then showed the runner `offline` and `containers` `queued`, still so more than 4 minutes later.
   - `create.sh` says "The browser tests need the 3 GB: with 2.5 GB they fail"; they fail with 3 GB too. The documentation blames only the other project's jobs and says "run it again", which cannot work while the service is stopped.
   - After a merge, every push to `main` would risk this, and later pull requests would wait up to 24 hours.
   - Two separate fixes are needed: make `e2e` fit, and make the service survive a killed process (for example `OOMPolicy=continue` and `Restart=always` in a systemd drop-in).

2. **`register.sh` cannot repair a registration that GitHub forgot, although the documentation says to run it again after 14 days.**
   Probe: read the source of the installed runner version (v2.339.1) and the machine's state; the script itself was not run, as instructed.
   - `ConfigureAsync` throws `Cannot configure the runner because it is already configured` whenever `.runner` exists. That file exists in the machine. `--replace` does not skip this check.
   - When the registration is gone at start-up, the listener's `invalid_client` branch returns `Failure` without deleting `.runner`.
   - So `config.sh` fails, `set -e` ends the script, and the service is not started. Local configuration must be removed first (`config.sh remove --local`).

3. **The machine reaches the Mac and another project's machine, although `docs/development.md` says it "reaches neither the Mac nor the other OrbStack machines".**
   Probe, from inside `romantize-ci`:
   - `curl http://192.168.0.227:5000/` (the Mac's own LAN address) returned `HTTP/1.1 403 Forbidden`, `Server: AirTunes`: the Mac's AirPlay service. Port 7000 also accepted a connection.
   - A TCP connection to `sb-ci.orb.local:22` (192.168.138.4) was accepted. Ports 445, 3000, 5000, 7000 and 8080 on that name were not, and neither was port 22 on this machine's own name, where nothing listens. Nothing was sent and no login was tried.
   - The direct addresses 192.168.139.128 and 192.168.139.56, and `host.orb.internal`, did not answer on the ports tried.
   - Code from any pull request runs here with root, so any service the Mac opens to the network is reachable by it.

4. **`remove.sh` erases the machine and reports success when GitHub was never told.**
   Probe: ran it with stand-ins for `gh` and `orb`; `gh` answered "please run: gh auth login" and exited 4. The script went on to `orb delete romantize-ci` and exited 0.
   - Cause: `set -e` ignores a failed command inside `for id in $(...)`. An expired login or no network leaves the runner registered on GitHub with its machine gone. Assign the list to a variable first.

5. **While `e2e` runs, its test servers are open on all of the Mac's network interfaces.**
   Probe: `lsof` on the Mac during the run showed OrbStack listening on `*:4173` to `*:4180`. OrbStack has `machines.forward_ports` and `machines.expose_ports_to_lan` on. Access from another device was not tried.
   - The documentation does not say it. These are settings of the whole OrbStack, shared with the other project, so changing them is the owner's decision.

## Notes

- `containers` was never seen running on this machine: its ARM images, port 8080 and the clean-up after it are unverified.
- `remove.sh` with `orb delete` refused (stand-in): GitHub's registration is already deleted, the machine stays, exit 1. Running it again finishes the job.
- `create.sh` accepts any existing `romantize-ci` without checking that it is isolated or has 3 GB.
- `create.sh` rewrites the runner's `.env` but does not restart the service, which reads it only at start: a changed hook has no effect until then. The hooks in use now are loaded.
- The machine is kept between jobs and `runner` has `sudo` and Docker, so a pull request can leave changes that affect later checks. `publish` builds elsewhere, from the source.
- While the billing block lasts, `publish` cannot start, so a merge to `main` deploys nothing. The documentation does not say so.
- The Mac is set to sleep after 1 idle minute; only running apps prevented it during this review. Jobs with nobody at the Mac may wait.
- The clean-up keeps images and build cache for 7 days, inside a 25 GB limit. Growth was not measured.
- The branch `claude/runner-smoke` is on GitHub and must be deleted, not merged.
- `romantize-ci` was left as found after the failure: its service is stopped and `containers` is waiting. `sudo systemctl start actions.runner.renatodts-romantize.romantize-ci` inside it brings it back.

## Fix pass

Findings 1 to 4 are fixed and 5 is documented. `e2e` runs with one worker and passed. The runner's service survives an out-of-memory kill, seen on 2026-12-22 at 09:59. The firewall was tried from both machines. `register.sh` first removes a local registration, tried on a copy of the runner's folder. `remove.sh` was read, not run.

After the review, the owner asked to publish the test address from the Mac too ("publicar o beta pelo mac"). `romantize-deploy`, the x64 build and the wait for free memory are from then, and no reviewer read them.
