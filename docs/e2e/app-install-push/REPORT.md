# Test report: app install push (branch `app-install-push`)

Date: 29 Nov 2026, about 10:15 to 10:30 IST. Tester: Claude, on the laptop.

## 1. Setup

- **Server:** the local dev server on `localhost:4321`, branch code, run with `EMULY_BASE_URL=https://localhost:4321` (push on) and `EMULY_MOCK=1` (poller off). The local SQLite database got the new migration (version 34).
- **Runner:** `scripts/verify/install-cli.ts` (was `harness.ts.txt`) runs the **real** runner modules on the laptop: `phone/runner/apps.mjs`, `install-notifier.mjs` and `events.mjs`, wired as in `runner.mjs`. Only Android, adb and the APK tools are fake. The events are signed with the real phone key.
- **Raw events:** for bodies that a real runner never sends (forged, too large, out of order), the harness signs and posts them itself.
- **Browser:** the built-in browser of the Claude app, signed in as the local test user (user 3), on test phones from `fixture.ts.txt`:

| Phone | Runner | State | Owner |
|---|---|---|---|
| `phone-push-new` | 42 | running | user 3 |
| `phone-push-old` | 41 | running | user 3 |
| `phone-push-stop` | 42 | stopped | user 3 |
| `phone-push-other` | 42 | running | user 2 |

- **Limits of this setup:**
  - No real codespace, so the video and the app list show "Phone connection unavailable". That is expected.
  - The browser pane ran in the background, so the page reported `document.hidden = true` and fired `visibilitychange` events every 1 to 2 s. For the test, the page was set to "visible" in JavaScript. That caused extra `/app/events` reconnects, which are a result of the setup, not of the code.
  - Screenshots from a background pane can be old. So the proof uses page text (`document.body.innerText`), a message probe on `emuly:installs`, and the network log.

## 2. Results

`harness-log.jsonl` has every event, with its time, `seq`, stage, HTTP status and server result.

| # | Case | What happened | Result |
|---|---|---|---|
| Happy path | Real upload, 40 KiB in 40 chunks, then validate, install, succeed | The runner made 45 saves but sent only 6 pushes (seq 1, 17, 33, 42, 44, 45). A repeated stage went once each 5 s, and each stage change went at once. All `applied`. The panel showed each stage, then "App installed" (`01`, `02`). | Pass |
| Failed install | Android answers `INSTALL_FAILED_INVALID_APK` | 4 pushes. The panel showed "Installation failed · The APK could not be installed" (`03`). | Pass |
| E1 | Out of order (seq 3 after seq 5) | `stale` | Pass |
| E2 | The same event twice | `already`, and `install_version` did not change | Pass |
| Older operation | An older install arrives late | `stale` | Pass |
| E3 | Runner restart during an upload | The new runner read seq 2 from disk and sent `expired` with seq 3: `applied` | Pass |
| E5 | Network down for 6 s during an install | During the outage, each newer state replaced the older one (seq 1, then 6, then 8). After the network came back, only the newest state (seq 9 `succeeded`) was sent: `applied` | Pass |
| E7 | Stopped phone, unknown codespace | `stale`, no row | Pass |
| E7 | Another user's phone | Applied only to user 2's own phone. User 3's `install_version` stayed 18, and user 3's messages held only user 3's phones | Pass |
| E8 | Bad signature, wrong key | 401 `bad_signature` | Pass |
| E9 | Bad stage, 3000-char message, `seq` 0, no `createdAt`, not JSON | 400 `bad_event`, nothing stored | Pass |
| E9 | 5 KiB body | 400 `bad_request` | Pass |
| Boot limit | Boot body of 2 KiB | 400 `bad_event` (boot keeps its 1 KiB limit) | Pass |
| E10 | Two tabs on one phone | One push showed "Installing app · two-tabs.example.com" in both tabs | Pass |
| E13 | Dismiss, then the same install with a higher `seq` | The message carried it, and the page kept it hidden. A new install then showed | Pass |
| E19 | Runner 41 phone | The message carried a stray install for it, but the page did not show it (push off) (`04`) | Pass |
| D9 backstop | One push, then silence | After 73 s with no change, the panel made one `GET /app-installs` (502 here, because no runner exists). No second call | Pass |
| No poll | Runner 42 phone during installs | 0 requests to `/app-events` in the network log | Pass |
| No full render | Install pushes | No `emuly:changed` (page refresh) from a push. The only refresh came from `last_activity_at`, which a page view updates (old behaviour) | Pass |

## 3. A bug found and fixed during the test

Each new SSE connection repeats the stored install in its first message. The panel counted that repeat as "a push came", which reset the 60 s backstop timer. With frequent reconnects, the backstop never fired. **Fix:** in `components/phone/phone-apps.tsx`, the timer resets only when the install really changed. After the fix, the backstop fired at 73 s.

## 4. Automated tests

`pnpm lint` passes. `pnpm test` runs 692 tests: 681 pass, 0 fail, and 11 are skipped. `pnpm build` passed before the backstop fix. The fix changes 4 lines in one client component.

## 5. Not tested in the browser

| Case | Why | Cover |
|---|---|---|
| E6 push off (no https base URL) | Needs a server restart with another env | Unit test `installPushOn` |
| E12 browser upload with `transferRunning` | Needs a real runner for the browser chunks | Same rule as the old SSE code |
| E15, E16 stop, start, purge | Server-only | `purge-deleted-phones.test.ts` |
| E18 database failure | Hard to force on SQLite | `install-events.test.ts` (503) |
| E20 runner 42 on an old server | Needs the old server | `events.mjs` does not retry a 4xx (unit test) |
| A real codespace | A codespace cannot reach `localhost`. A real run needs a public https URL (for example a Tailscale Funnel) | Run after deploy, section 4.5 of the plan |

## 6. Files

- `scripts/verify/install-cli.ts` (was `harness.ts.txt`): the runner harness. It reads the token key from `.env.local` and never logs it.
- `fixture.ts.txt`: the test rows. `teardown` removes them.
- `harness-log.jsonl`: every event from every run.
- `01` to `04`: screenshots.

## 7. Real phone: before and after (29 Nov 2026, 10:34 to 11:05 IST)

**Setup:**
- **Phone:** `phone-bright-fox` (ditipriya02), a real codespace with runner 42.
- **Server:** the local dev server, with `EMULY_BASE_URL` set to a Tailscale Funnel URL, so the runner could post events to the laptop. The Funnel was closed after the test.
- **Install:** the same 12.7 MB APK (`https://f-droid.org/F-Droid.apk`) from the Apps panel, two times.
- **Before:** the page saw `runner_version = 41`, so it used the old `/app-events` poll.
- **After:** the page saw `runner_version = 42`, so it used the push.

**A gap found on the real phone, and fixed:** after a boot, `phones.runner_version` stayed empty. The server wrote it only in the runner-update loop, and that loop skips phones that are in use. So the page turned push off. Now the boot stores `RUNNER_VERSION` in the same write that marks setup ready (`lib/phone/phone-mutations.ts`), with a test. After a stop and a start, the column was 42 while Android was still booting.

### What the user sees

Delay = the time a stage label shows in the panel, minus the runner's `updatedAt` for that stage. Both clocks are synced to internet time. There is one sample for each mode.

| Stage | Before (poll) | After (push) |
|---|---|---|
| Checking APK | 0.36 s | 0.40 s |
| Installing app | 0.55 s | 0.44 s |
| App installed | 1.36 s | 1.17 s |
| **Mean** | **0.76 s** | **0.67 s** |

The difference is inside the noise of one sample. The user sees no real change. Both modes showed every stage in order.

### Server work for one install

| | Before (poll) | After (push) |
|---|---|---|
| Panel streams to `/app-events` | 1 for each install (13 here, from the background-pane reconnects) | **0** |
| Runner calls from Vercel | 1 every 1.5 s while the install runs (about 10 for this 15 s install) | **0** |
| Turso reads | 2 every 1.5 s (about 20) | 1 extra installs read for each push (5) |
| Calls from the runner | 0 | 5 small signed POSTs (one for each stage change) |
| Messages to the page | 8 `/app-events` messages | 5 push messages on the stream that was open already |
