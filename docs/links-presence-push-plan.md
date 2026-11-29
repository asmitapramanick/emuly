# Plan: remove the 30 s presence, links and proxy polls (fix 3)

Status: research done, not built. Date: 29 Nov 2026.

## 1. What the code does now

### 1.1 Presence (`components/phone/phone-video-connection.ts`, `phone-timing.ts`)

- After each stream ticket, the page calls `report("presence")`, then repeats it every 30 s (`setInterval`, line ~190).
- The same 30 s interval also checks the ticket renew. The renew happens after **15 min**, not 280 s. (My earlier note said 280 s. That was wrong: 270 s is the SSE life, not the ticket.)
- Extra presence calls: on `visibilitychange` (with `hidden`), and on `resume` after a tab switch.
- The screenshot fallback (`createFallback`) has its own 30 s presence interval and a 15 min renew.
- `phoneTiming` returns at once when `attemptId` is empty. The server gives an `attemptId` only when `EMULY_DIAGNOSTICS=1`. Production has this variable, and the 895 `/timing` calls in 12 h show that it is on.

### 1.2 What the server does with presence (`lib/phone/phone-observation.ts`)

- `ingest` accepts at most 1 presence each 10 s for each attempt, and at most 180 reports for each attempt.
- Each accepted presence writes a step with `presenceLeaseMs: 75000` (the contract limit is 75000). It means "a viewer is here for the next 75 s".
- `store.write` runs about 4 Turso queries: the operation check, the old-step check, the count, and the insert.
- A viewing session with no new step for `ABANDONED_AFTER_MS` (6 min) is closed by `closeQuietViewingSessions`.
- The viewing window is in memory on one Vercel instance, so it is already approximate.
- **Readers:** only `scripts/diagnostics.ts` (an operator report, local only). Presence does not change keep-awake, stop, or any product behaviour.

### 1.3 Links and proxy (`components/phone/phone-links.tsx`)

- Every 30 s while the tab is visible: `GET /v1/phones/[id]/links`, then `GET /v1/phones/[id]/proxy`. Both go Vercel → runner.
- The panel shows nothing when there is no link and the mode is not `laptop`. So for most users, all calls return "empty", every 30 s.
- An old runner without `/egress` answers `runner_update_required`. Then the page stops asking `/proxy`.

## 2. Risk 1 result: the runner changes links and proxy by itself

The server-only idea ("the server raises `user_changes.version` on each change") **does not work**. The runner changes this state with no server call:

| Change | Where | Shown in the panel as |
|---|---|---|
| The laptop tunnel starts or stops listening | `links.mjs` `list()` → `listening` | Port row "Open" / "Waiting" |
| The relay websocket connects or drops | `links.mjs` `relay()` → `relay_connected` | Port row "Open" / "Waiting" |
| A link is removed 60 s after its tunnel goes (`LINK_LOST_MS`), or 120 s after a create with no tunnel (`LINK_UNUSED_MS`) | `links.mjs` `prune()`, every 15 s | The row goes away |
| A runner restart forgets all links | `runner.mjs` | Rows go away |
| The phone stops | `links.clear()` | Panel hides (already from `running`) |
| The laptop proxy drops | `egress.upstreamOpen()` → `laptop_connected` | "Paused, reconnecting" |
| An unlocked proxy with no laptop goes back to direct (`EGRESS_LOST_MS`) | `runner.mjs` | Internet row goes away |
| UDP block on or off | `applyUdpRules` | Text in the ⓘ |

So the fix needs a **runner push**, the same pattern as fix 1.

## 3. Risk 2 result: presence and diagnostics

- If presence comes every 280 s, but each step says "here for 75 s", the timeline shows a viewer who leaves and comes back. That is wrong data.
- If the gap is more than 6 min, the server closes the viewing session while the user still watches.
- The ticket renew (15 min) is too slow to carry presence alone.

## 4. Proposed design

### 4.1 Links and proxy: runner push (runner 43)

1. **Runner:** a new `links-notifier.mjs`, like `install-notifier.mjs`. It builds one summary: `{ seq, links: [{port, route, open}], egress: {mode, port, lock, laptop_connected, udp} }`.
   - It checks the summary after each `add`, `remove`, `prune`, relay open or close, egress `set`, and every 15 s (the prune tick already reads `listening`).
   - It sends `links.state` through the signed `/api/runner/events` channel **only when the summary changed**. It keeps the newest one during a network loss, like the install notifier.
   - `seq` is stored on disk, so a restart does not go back.
2. **Server:** `links.state` in `EVENT_TYPES` (1024-byte limit). A new table `phone_links_state (phone_id, seq, body, updated_at)` and the existing `user_changes.install_version` raised on each applied change. (Option: rename the idea to "live version". The counter already avoids a full render.)
3. **Dashboard stream:** the message gets `links: {[phoneId]: summary}`, next to `installs`.
4. **Page:** `PhoneLinks` reads the summary from the `emuly:installs`-style event (`emuly:live`). No timer on runner 43+.
5. **Old runner (≤ 42):** keep the 30 s poll as now. Same gate as `installPushOn`.
6. **Backstop:** one `GET /links` when the panel mounts, so the first view never waits for a push. No repeated poll.

### 4.2 Presence: fewer calls, data stays correct

Recommended: **send presence each 5 min**, and stamp `presenceLeaseMs: 330000`.
- 5 min is less than the 6 min close limit, so a session never closes while the user watches.
- The lease covers the gap, so the timeline stays continuous.
- `visibilitychange`, `resume`, start, and the ticket renew still send presence at once. So "hidden" and "back" stay exact.
- On page close, `navigator.sendBeacon` sends one `presence` with `hidden`. The session then ends on time, not 5 min late.
- The contract limit `presenceLeaseMs: [0, 75000]` changes to `[0, 330000]`. Old steps stay valid.
- The 15 min renew check moves to its own timer, so it does not depend on presence.

Decision (29 Nov 2026): diagnostics stay on, because they are necessary. Presence goes to every 5 min. `EMULY_DIAGNOSTICS=0` was rejected.

## 5. Edge cases to test

### Links and proxy
| # | Case | Expected |
|---|---|---|
| L1 | First page open with a link already there | Row shows at once (mount read) |
| L2 | `emuly link` creates an ssh link | Row shows "Waiting", then "Open" when the tunnel listens |
| L3 | Relay link connects and drops | "Open" ↔ "Waiting" within ~2 s |
| L4 | Laptop process killed | "Waiting", then the row goes after ~60–75 s (prune) |
| L5 | Link created, no tunnel | Row goes after ~120–135 s |
| L6 | `emuly proxy on`, then laptop drops | "Through your computer" → "Paused, reconnecting" |
| L7 | Unlocked proxy, laptop gone | Back to direct, Internet row goes |
| L8 | Locked proxy, link gone | "Off until you turn it back on" stays |
| L9 | Runner restart | Rows go; `seq` from disk keeps order |
| L10 | Network loss on the runner | Only the newest summary is sent after it comes back |
| L11 | Out-of-order, duplicate, forged, too-large events | `stale`, `already`, 401, 400 |
| L12 | Phone stop, start | Panel hides, then shows the new state |
| L13 | Two tabs, two phones, another user's phone | Each tab sees only its own phone and user |
| L14 | Runner 42 phone | Old 30 s poll still runs |
| L15 | Tab hidden, then visible | Shows the current state at once (stream snapshot) |
| L16 | No links, direct mode (most users) | 0 calls to `/links` and `/proxy` after the mount read |

### Presence
| # | Case | Expected |
|---|---|---|
| P1 | 20 min watch, tab visible | One viewing session, continuous lease, 1 renew at 15 min |
| P2 | Tab hidden 2 min, then back | `hidden` step and a `none` step at the right times |
| P3 | Page closed | Beacon step; session closes ~6 min later, not ~11 min |
| P4 | Screenshot fallback | Same 5 min rhythm, renew still works |
| P5 | `EMULY_DIAGNOSTICS=0` | No `/timing` calls at all (as now) |
| P6 | Ticket renew fails | Old attempt keeps working, no crash |
| P7 | Old steps with a 75000 lease | Report still reads them |

## 6. How we prove nothing changed for the user

1. **Side-by-side run.** Two tabs on one real phone: tab A on the old code (runner 42 path), tab B on the new code. A script runs L2 to L9. A probe records each panel text change with a time. The final texts must match, and tab B must not be slower.
2. **Request count.** The network log for 10 min with one open tab, before and after. Target: `/links`, `/proxy` from 20 + 20 to 1 + 1. `/timing` from 20 to about 2 to 4.
3. **Diagnostics compare.** One 20 min session before and after through `scripts/diagnostics.ts timeline`. Same session count, same outcome, same `first_painted` and `reconnect` steps. Only the number of presence rows changes.
4. **Unit tests** for the notifier (change detection, seq, newest-only), the event parser, the stream message, and the lease contract.
5. `pnpm lint`, `pnpm test`, `pnpm build`.

## 7. Expected gain

- 12 h sample: `/timing` 19 s, `/links` 23 s, `/proxy` 8 s = 50 s.
- After: about 90% less presence, about 95% less links and proxy, plus small pushes on real changes. About 45 s of each 12 h.
- About **0.75 h each month** (19% of the 4 h limit). The measured run will give the real number.

## 8. Needs production migration

`phone_links_state` is a new table. Migrate production before this code goes live.
