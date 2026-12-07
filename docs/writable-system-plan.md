# Writable system: plan

Status: plan only. Nothing is built. Date: 2026-12-04.

## Goal

The user or the agent can turn on a writable `/system` for one phone after it was created.
The main use is HTTPS inspection: install a CA certificate into the system trust store.
Other phones keep the fast, normal boot. The fork's change turns the flag on for all phones; we do not merge it.

## Rules

- Off by default. Only an explicit call turns it on.
- When `writable_system` is false, no response, CLI output, skill text or dashboard element shows a warning.
- When it is true, every phone read shows the three warnings (see "Warnings").
- The flag stays on after stop, start and codespace restart, until someone turns it off.

## Facts from the code

| Fact | Where |
|---|---|
| Emulator flags are one array; launch is one `setsid ... emulator` line | `phone/scripts/boot.sh:122-156` |
| Per-phone settings come from `$HOME/emuly/device.env` (sourced) | `boot.sh:80-86` |
| `device.env` is written only at setup, over codespace SSH | `lib/phone/phone-setup.ts:66-71,225` |
| `quickCheck` skips setup for a ready runner, so `device.env` is not rewritten on wake | `lib/phone/phone-mutations.ts:254` |
| No flow exists to change a setting after create | — |
| Runner routes: `POST /boot` (:446, runs boot.sh at :455), `POST /stop` (:468); auth `x-phone-secret` (:560); capabilities in `/health` (:442) | `phone/runner/runner.mjs` |
| The adb proxy refuses `root`, `unroot`, `reboot`, `remount`, `disable-verity` | `phone/runner/adb-protocol.mjs:196-204` |
| `RUNNER_VERSION = 57` | `phone/runner/contracts.mjs:61` |
| Phone JSON for list and read comes from `view()` | `lib/phone/phone-agent-api.ts:209-214` |
| One folder with `route.ts` per action; proxy is the model | `app/v1/phones/[id]/proxy/route.ts`, `lib/phone/phone-links-api.ts:136` |
| 41 migrations; next is entry 42 | `lib/data/migrations.ts` |
| CLI command map; `proxy()` is the model | `bin/emuly.mjs:1298,1375` |
| No CA, MITM or certificate code exists | runner, `lib/`, `bin/` |
| Event helper `event(userId, phoneId, kind, message)` | `phone-mutations.ts:368` |
| `AGENT_RUNBOOK_VERSION = "2026-12-02.3"` | `lib/agent-runbook.ts:12` |

## Design decision: where the flag lives

The runner owns the flag on disk. The database keeps a copy for reads and the dashboard.

- The runner writes `$HOME/emuly/system.env` with `EMULY_WRITABLE_SYSTEM=1`. This file is separate from `device.env`, so setup does not overwrite it.
- `$HOME` stays on a codespace stop, like the AVD itself. (`/tmp` is lost; we do not use it.)
- Reason: the server cannot rewrite files on a wake (`quickCheck` skips SSH). A runner route needs no SSH trip, so it is faster.

## Step 1. Database (migration 42)

```sql
ALTER TABLE phones ADD COLUMN writable_system INTEGER NOT NULL DEFAULT 0;
ALTER TABLE phones ADD COLUMN writable_system_at INTEGER;
```

- Add as a new entry at the end of `MIGRATIONS`.
- Run the migration on production Turso before the push (AGENTS.md steps).

## Step 2. boot.sh

- After line 86, source `$HOME/emuly/system.env` if it exists.
- In the `flags` array, add `-writable-system` only when `EMULY_WRITABLE_SYSTEM=1`.
- Print `system: writable` in the boot log, so a diagnostic run shows it.
- Turning off: remove the flag. The emulator then boots the read-only image; overlay changes are no longer used.
- Test: does a cold boot with `-no-snapshot` keep the overlay (`system.img.qcow2`)? This test decides warning 2.

## Step 3. Runner (RUNNER_VERSION 58)

New routes, all behind `x-phone-secret`:

| Route | What it does |
|---|---|
| `POST /system/writable` body `{on: boolean}` | Write or delete `system.env`. If the emulator runs: stop it (stop.sh), then run boot.sh again through the same `boot` promise and `exclusive()`. Return `{writableSystem, rebooted, bootMs}`. |
| `POST /system/cert` body `{pem}` | Needs the flag on. Run `adb root`, `adb remount`, compute the subject hash, push to `/system/etc/security/cacerts/<hash>.0`, `chmod 644`, reboot, wait for boot. Return `{installed: "<hash>.0"}`. |
| `GET /health` | Add `"writableSystem"` to capabilities and report the current value. |

- The runner calls adb directly. The adb proxy keeps refusing `root` and `remount` for agents, so agents get only these narrow routes.
- Check the PEM: one certificate, CA flag set, size limit 16 KB. Never log the PEM.
- Android 14+ reads CA certs from the APEX `com.android.conscrypt`. Check the image's API level; on 14+ use a bind mount over `/apex/com.android.conscrypt/cacerts` after boot. Decide this in the step 2 test.

## Step 4. Server and /v1 API

- `lib/phone/phone-system-api.ts` (new): `writableSet(request, id)` and `certInstall(request, id)`. Same auth and ownership check as `phone-links-api.ts`.
- Routes: `app/v1/phones/[id]/system/writable/route.ts` (POST, DELETE) and `app/v1/phones/[id]/system/cert/route.ts` (POST). Wrap in `withApiUsage`. Wire in `lib/api.ts`.
- On success: update `writable_system` and `writable_system_at`. Write event `system_writable_on` or `system_writable_off`, and `system_cert_installed`, with no PEM in `meta`.
- `cert` when the flag is off: turn it on first (one reboot), then install. The agent needs one call.
- The phone must be running. If not, return the usual `409` with a hint to start it.

### Warnings in `view()`

`phone-agent-api.ts:209-214`: add the fields only when the flag is true.

```ts
...(phone.writable_system ? {
  writable_system: true,
  writable_system_since: iso(phone.writable_system_at),
  warnings: WRITABLE_SYSTEM_WARNINGS,
} : {})
```

When false, the keys are absent, not `false`. The same constant goes into the enable response.

## Warnings

```
1. Boot is slower and disk use grows: system writes go to a copy-on-write overlay.
2. System changes can be lost after a cold boot. Check your change after each restart.
3. The system is not read-only now. An app can make itself permanent. Install only apps you trust.
```

Change the text of 1 and 2 after the step 2 test gives real numbers.

## Step 5. CLI (`bin/emuly.mjs`)

- `emuly system writable on|off [--phone <id>]` → POST or DELETE `/v1/phones/<id>/system/writable`.
- `emuly cert install <ca.pem> [--phone <id>]` → POST `/v1/phones/<id>/system/cert`.
- Print `warnings` from the response only when present. Add both to the command map and to `AGENT_COMMANDS` and the usage text.

## Step 6. Skill (`AGENT_RUNBOOK_VERSION` → next value)

- New `references/tasks/system.md`: when to use, the two commands, the three warnings.
- `SKILL.md`: one line. "If a phone read has `writable_system`, read `warnings` before you change system files; check your change after each restart; turn it off when done."
- `references/tasks/adb.md:14`: say that `root` and `remount` stay refused; use `emuly cert install`.
- `references/tasks/proxy.md`: link HTTPS inspection to `system.md`.

## Step 7. Dashboard

- `components/phone/phone-card.tsx:43`: a `Pill` "System writable" only when the flag is true. Title text holds the three warnings.
- The phone page: one off switch next to the pill. It asks for confirmation, because it reboots the phone.
- No toggle on create. The agent turns it on when it needs it.

## Step 8. Tests and checks

- `lib/phone/phone-agent-api.test.ts`: `view()` has no `warnings` key when false; has all three when true.
- Route tests: auth, not-owner, phone stopped (409), cert too large, not a CA.
- Runner: a unit test for `system.env` read and write, and for PEM checks.
- Measure on a real phone, flag off and on: cold boot time, disk use after boot, disk use after 1 hour of use.
- End to end: install a mitmproxy CA, open an HTTPS site, see it in mitmproxy. Restart the codespace and check that the cert stays.
- `pnpm lint`, `pnpm test`, `pnpm build`; then `pnpm verify:push` in the sbx xl sandbox.

## Order of work

1. Step 2 test by hand on one phone (the overlay and APEX questions). Stop if the overlay does not stay on cold boot.
2. Steps 1, 2, 3 together (runner 58).
3. Step 4, then 5, then 6, then 7.
4. Step 8, migrate production, push.

## Open questions

- Does `-writable-system` work with our system image and `-no-snapshot`? (Step 2 test.)
- API level of the image: is the APEX bind mount needed?
- Do we also want `emuly cert remove`? (Turning the flag off is enough for a start.)
- Self-host (`deploy/selfhost/Dockerfile`): same flag through `system.env`; no Dockerfile change.
