# PR 57 local test (localhost:4321)

Date: 4 Dec 2026, 21:40–22:15 IST. Account: ditipriya02 (test account). Phone: phone-bright-fox (generic, Android 16).
Branch: dev at 55f6d7c, plus the fixes below. Local SQLite at migration 44. Runner 59 loaded on wake.

## Results

| Area | Case | Expected | Actual | Result |
|---|---|---|---|---|
| Migrations | 42, 43, 44 run | user_version 44, new columns and table | user_version 44; `phones.writable_system`, `diagnostic_skill_updates`, `star_prompt_*` present | PASS |
| Skill hint | `skill_update` is the first field | first key | first key in `/v1/phones` and phone reads | PASS |
| Skill hint | `X-Emuly-Skill-Update` header | on JSON with the hint | header = latest version | PASS |
| Skill hint | newest skill sends no hint | no field, no header | none | PASS |
| Skill hint | images unchanged | no header on PNG | `/screenshot` has no header | PASS |
| Update data | `skill_hint_sent`, `skill_download`, `cli_download`, `cli_hint_sent`, `old_cli`, `old_client` | each counted | all counted for 2026-12-04 | PASS |
| Update data | `diagnostic_skill_updates` | old_at, then new_at, minute precision | one row, hashed caller, both set | PASS |
| System | `GET /system` | flag, certs | `{writable_system, certs, restarting}` | PASS |
| System | writable on (API, empty POST) | 202, restart, warnings | 202, warnings in phone reads and `/system` | PASS |
| System | `/system` can be written after writable on | `su 0 touch /system/x` works | **read-only**: verity on, `mount -o remount,rw` fails | **FAIL (bug 1), fixed** |
| System | `restarting` ends after the restart | false when Android is ready | stayed true 10 min (600 s `boot.sh` timeout); writable off got 409 | **FAIL (bug 2), fixed** |
| System | writable off (API) | 202, read-only, no warnings | after fix: ready in 43 s, read-only, warnings gone | PASS |
| System | writable on (CLI) | 202, writable after ready | after fix: ready in 33 s, `su 0 touch /system/...` works | PASS |
| System | second change while restarting | refused | 409 `phone_not_ready` | PASS |
| Certs | install (API and CLI) | `<hash>.0`, applied | `a22954fe.0` (= openssl subject_hash_old), applied | PASS |
| Certs | in zygote and app namespaces | file in APEX store | present in zygote64 and SystemUI | PASS |
| Certs | back after a boot | applied again | after fix: present after stop/start and after each writable restart | PASS |
| Certs | remove | gone from list, next boot | `takes_effect: next_boot` | PASS |
| Certs | bad input | 400 | bad PEM, private key, missing pem, non-CA cert, bad name: all 400 with a clear message | PASS |
| Auth | no key | 401 | 401 | PASS |
| Screenshot | dashboard `?size=thumb` | quarter size | 180×360, 54 KB (full: 720×1440, 735 KB) | PASS (after dev fix, bug 4) |
| APK | same `sha256` again | `cached: true`, no chunks | cached, installed, `succeeded` | PASS |
| APK | `use_dev_loop` | second chunked upload in 10 min | hint on the second upload's chunk reply | PASS |
| APK | `emuly install` | Success, no self-hint | Success, but got `use_app_installs` ("use emuly install") | **FAIL (bug 3), fixed** |
| Star toast | not in first 30 s | hidden | hidden at 5 s and 15 s | PASS |
| Star toast | shows after 5 agent actions | shows | shows; counted `star_prompt_shown` | PASS |
| Star toast | × | hidden, next in 3 days | `shown=1`, `next_at` +3 days, `star_prompt_closed` | PASS |
| Star toast | during the 3 days | no toast | none after 7 actions and 35 s | PASS |
| Star toast | Star on GitHub | opens repo, never again | repo opened, `done=1`, `star_prompt_starred` | PASS |
| Star toast | layout | clear of other controls | feedback button covered the × | **FAIL (bug 5), fixed** |
| Settings | `/app/settings` while signed in | goes to `/app/settings/hours` | redirects | PASS (your change) |

Not tested: the star toast after an app install from the Apps panel (the code path is the same as actions). The first-day rule and the 3-show limit are covered by unit tests only.

## Bugs found and fixed

1. **Writable system did not make `/system` writable.** `-writable-system` only allows a remount. Agents cannot remount: the adb proxy refuses `remount` and `reboot`, and `su 0 mount -o remount,rw /` fails while verity is on. Fix in `phone/scripts/boot.sh`: on a writable boot, run `su 0 remount`. The first time it turns off verity and asks for a reboot, so boot reboots once and runs `remount` again.
2. **The runner's restart waited 10 minutes.** In `boot.sh`, the shell that feeds the emulator log kept boot.sh's stdout open. So `run(boot.sh)` in the runner ended only at its 600 s timeout. Effects: `restarting: true` for 10 min (writable off got 409), CA certs not put back after that boot, a false `boot.failed` push at the timeout. Fix: that shell sends its own output to `/dev/null`. This also affects every runner `POST /boot`, not only writable restarts.
3. **`emuly install` got a hint to use `emuly install`.** Fix in `lib/agent-hints.ts`: no `use_app_installs` for calls with `x-emuly-client: cli/...`. Test added.
4. **Dev only: stale phone screen on localhost.** `public/sw-dev.js` cached every `.png` and ignored the query, so `/app/phones/<id>/screen.png` always came from cache. Fix: skip `/app/` paths; cache name v2. Not from this PR.
5. **Star toast under the feedback button.** Fix in `components/interaction.module.css`: the star toast sits 84 px from the bottom.

Skill: `references/tasks/system.md` now says `/system` is writable with `su 0`. `AGENT_RUNBOOK_VERSION` is `2026-12-04.5`.

## Notes

- A writable boot that needs the verity reboot takes longer. Measured by hand: about 40 s more.
- An Android reboot that the runner does not start (for example `su 0 reboot`) loses the CA certs until the next runner boot. Agents cannot run `adb reboot`, so this is rare.
- `next dev` logs "Could not validate `instant`" for the `/app/settings` redirect. The redirect works.
- `lint`: warnings only, all old. `test`: 844 pass, 0 fail.
