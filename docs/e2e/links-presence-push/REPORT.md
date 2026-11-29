# Test report: links and proxy push (branch `links-presence-push`)

Date: 29 Nov 2026, about 11:20 to 11:35 IST. Tester: Claude, on the laptop. Code was not committed and not changed.

## 1. Setup

- **Server:** the local dev server on `localhost:4321`, branch code, run with `EMULY_BASE_URL=https://localhost:4321` (push on) and `EMULY_MOCK=1` (poller off). `pnpm dev` created the new `phone_links_state` table in the local SQLite database.
- **Runner:** `scripts/verify/links-cli.ts` (was `harness.ts.txt`) runs the **real** runner modules on the laptop: `phone/runner/links-notifier.mjs` (with its real `linksSummary`) and `events.mjs`, wired as in `runner.mjs`. Only the links and egress state is fake: the harness gives it in the same shape as `GET /links` and `egressStatus()`. The events are signed with the real phone key from `.env.local`. The key is never logged.
- **Raw events:** for bodies that a real runner never sends (forged, bad, too large, out of order), the harness signs and posts them itself.
- **Browser:** the built-in browser of the Claude app, signed in as the local test user (user 3), on test phones from `fixture.ts.txt`:

| Phone | Runner | State | Owner |
|---|---|---|---|
| `phone-links-new` | 43 | running | user 3 |
| `phone-links-old` | 42 | running | user 3 |
| `phone-links-stop` | 43 | stopped | user 3 |
| `phone-links-other` | 43 | running | user 2 |

- **Limits of this setup:**
  - No real codespace. So the video shows "Screen unavailable", and the mount read `GET /links` and `GET /proxy` answer 502. That is expected. The push still drives the panel.
  - The browser pane runs in the background. The page was set to "visible" in JavaScript (`document.hidden`, `visibilityState`, and `visibilitychange` blocked).
  - Screenshots from the pane are often old or cut off. So the proof uses the panel text (a `MutationObserver` on the "Your computer" box), an `emuly:links` event probe, a `fetch` wrapper, and the network log.
  - The dev build runs React Strict Mode. So the mount read shows 2 `/links` and 2 `/proxy` requests in the network log. Production makes 1 of each.

## 2. Results

`harness-log.jsonl` has every event, with its time (`ms`), `seq`, state, HTTP status and server result.

### Server and event cases

| # | Case | What happened | Result |
|---|---|---|---|
| L11 | First event | `applied` | Pass |
| L11 | The same event twice | `already` | Pass |
| L11 | Same body, higher `seq` | `already` (no new write) | Pass |
| L11 | Out of order (`seq` 5 lower) | `stale` | Pass |
| L9 | Runner restart | The first runner sent seq 1, 2. The new runner read `{"seq":2}` from disk and sent seq 3: `applied`. Each `set` call in the browser test is also a new runner, and seq went on from 13 to 49 with no `stale` | Pass |
| L10 | Network down during 3 changes | During the outage, each newer summary replaced the older one (seq 5, then 6, then 7; each stopped retrying when a newer one came). After the network came back, only seq 7 was sent: `applied` | Pass |
| New | Resend after a send that failed for good (`resendMs` 4 s, tick 1 s in the harness) | 7 tries in 9 s, then "not delivered". The state did not change. 4.2 s later the tick sent it again with a new seq 12: `applied`. In the next 8 s there was no extra send | Pass |
| New | Resend of a state that the server already has | `already` (no harm) | Pass |
| L11 | Bad signature, wrong key | 401 `bad_signature` (2 of 2) | Pass |
| L11 | Bad route, bad mode, port 0, port 70000, duplicate port, 17 links, `seq` 0, `open` not a boolean, not JSON | 400 `bad_event` (9 of 9), nothing stored | Pass |
| L11 | Body of 1285 bytes (over 1024) | 400 `bad_event` | Pass |
| Limit | 16 links (839 bytes) | `applied` | Pass |
| L12 | Stopped phone | `stale`, no row | Pass |
| - | Unknown codespace | `stale` | Pass |
| L13 | Another user's phone | Applied to user 2's phone only. User 2's `install_version` went 3 to 4. User 3's stayed 40. User 3's `/app/events` messages held only `phone-links-new` | Pass |

### Browser cases

| # | Case | What happened | Result |
|---|---|---|---|
| L2, L3 | Runner 43 phone, walk through 9 states (8 s apart) | Panel text, in order: `Port 8081 Waiting`, `Port 8081 Open`, `+ Port 3000 Open`, `Port 3000 Waiting`, only `Port 3000 Waiting` (8081 removed), `Internet Through your computer`, `Paused, reconnecting`, `Off until you turn it back on`, then hidden (back to direct). Every state showed (`01`, `02`) | Pass |
| Delay | Push to panel text | Walk 1: mean 0.58 s, max 1.12 s (9 samples). All runs: 24 samples, mean 0.62 s, range 0.0 to 1.39 s. The time is from the runner's POST reply to the DOM change. The range fits the stream's check interval | Pass |
| L16 | No poll on runner 43 | Tab A: 0 `/links` and 0 `/proxy` requests in 514 s after the mount read, with about 30 pushes in that time (network log, `fetch` wrapper and resource entries agree). Tab B: 0 in about 270 s | Pass |
| No full render | Pushes | 0 `emuly:changed` events from about 30 pushes. There were 3 `emuly:changed` events, at times with no push: 2 when the other tabs opened (a page view updates `last_activity_at`, old behaviour) and 1 more, 33 s after the nearest push | Pass |
| L14 | Runner 42 phone | The old poll still runs: 9 `/links` + `/proxy` pairs, 30.0 s, 30.0 s, 31.0 s, 29.0 s, 30.0 s, 31.0 s, 30.0 s, 30.0 s apart (mean 30.1 s) | Pass |
| L13 | Two tabs on the same phone | One push (`Port 8081 Open`) showed in both tabs, after 0.59 s and 0.77 s | Pass |
| L1, L15 | New tab on the runner 43 phone | The panel showed the stored state (`Paused, reconnecting`) from the first stream message, although the mount read failed with 502 | Pass |
| Section 6 | Panel text: push vs old poll | For the same 9 states, tab A (push) and the runner 42 tab (poll, with `fetch` answering the runner's raw `/links` and `/proxy` shapes) showed the same text, 9 of 9. For the 5 states where the panel shows the info text, the panel HTML (titles and aria labels) was also the same, with the CSS class names removed | Pass |
| Presence | Browser | No new console errors. There is no real stream ticket, so presence cadence is not shown here. The unit test "a live stream sends presence every 5 minutes, renews its ticket at 15 minutes, and beacons once on page close" covers it | Unit test |

## 3. Bugs

No bug found in the new code.

Notes (not bugs in this change):
- **The old poll path shows a short wrong row.** When the proxy turns on, the old path first sets the links and only then reads `/proxy`. So for a moment it shows `Port 9050 Open` before `Internet Through your computer`. The push path sets both at once, so it does not do this.
- **One missed middle state, once.** In one 9-state burst (3 s apart), the background tab B did not show the first 2 states. It showed the 3rd state and every later state, and its final state was right. A repeat with an `emuly:links` probe in tab B showed 4 states of 4. I could not reproduce it. It is likely a stream reconnect or background-tab throttling in the test pane. The design sends only the newest state, so a missed middle state is allowed.
- **`/timing` 400.** The page posts `reconnect` with `socket_closed` after each failed video socket. The server answers 400 `invalid_input`. This comes from the existing `ingest` rules in `lib/phone/phone-observation.ts`, not from the changed lease. It happens because no codespace exists.

## 4. Automated tests

`pnpm lint` passes. `pnpm test` runs 705 tests: 694 pass, 0 fail, and 11 are skipped. `pnpm build` was not run in this test.

## 5. Not tested in the browser

| Case | Why | Cover |
|---|---|---|
| L4, L5, L7 prune and fallback timers (60 s, 120 s, `EGRESS_LOST_MS`) | Need the real `links.mjs`, `egress.mjs` and a tunnel | The harness sent the end states ("row gone", "back to direct"), and the panel showed them. The 15 s tick is in `runner.mjs` |
| L12 phone stop, then start, in the browser | Needs the real stop flow | The server answers `stale` for a stopped phone, and the stream reads only running phones (`readLinks`) |
| Push off (no https base URL) | Needs a server restart with another env | Unit test of `linksPushOn` |
| P1 to P7 presence | No stream ticket without a codespace | Unit tests in `phone-video-connection.test.ts` and `diagnostics.test.ts` |
| A real codespace | A codespace cannot reach `localhost`. A real run needs a public https URL | Run after deploy |

## 6. Files

- `scripts/verify/links-cli.ts` (was `harness.ts.txt`): the runner harness. It reads the token key from `.env.local` and never logs it.
- `fixture.ts.txt`: the test rows and the test session. `teardown` removes them.
- `harness-log.jsonl`: every event from every run (233 lines).
- `01-ports-open.jpg`: the panel after a push, `Port 8081 Open`, `Port 3000 Open`.
- `02-proxy-locked.jpg`: the panel after a push, `Internet Off until you turn it back on`.

## Real phone (29 Nov 2026, 11:35 to 11:45 IST)

**Setup:**
- **Phone:** `phone-bright-fox` (ditipriya02), a real codespace. It booted with **runner 43**.
- **Server:** the local dev server, with `EMULY_BASE_URL` set to a Tailscale Funnel URL and `EMULY_DIAGNOSTICS=1`. The Funnel was closed after the test, and the phone was stopped.
- **Measure:** a page probe recorded each `emuly:links` push, each change in the panel text, and each request. The page stayed open for 7 min.

| Check | Result |
|---|---|
| First push after boot | seq 1 (direct mode, no links) was stored in `phone_links_state` |
| `POST /links` with a relay link and no tunnel | Panel showed "Port 8081 · Waiting" **1.75 s** later, including the Funnel round trip |
| The runner removed the link by itself (no tunnel, about 128 s) | The panel hid the row when the push arrived (seq 3) |
| `GET /links` and `GET /proxy` after the page opened | **0 in 7 min** (the old code makes 14 of each) |
| Presence | Steps at 06:09:01 and 06:14:01 UTC, **exactly 5 min apart**, each with `presenceLeaseMs` 330000 |
| `/timing` calls from 88 s to 420 s | **1** (the old code makes about 11) |
| Viewing sessions | One session, still `running` while the page was open, so no false close |

The other `/timing` calls came in bursts when the video connected or reconnected. They are `first_decoded`, `first_painted`, `direct_path` and `screenshot_fallback`, which are one-time milestones, not polls.

**Limits:** during the run, someone also clicked in the page, which moved it to the Log tab. That did not change the request counts above. No before run on the same phone: the old cadence (2 calls each minute for each of `/links`, `/proxy` and `/timing`) comes from the old code and from the local runner 42 test (30.1 s gaps).
