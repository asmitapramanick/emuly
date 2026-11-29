# Plan: one live stream for each phone tab (fix 2)

Status: research done, not built. Date: 29 Nov 2026.

## 1. What the code does now

### 1.1 The `/actions` stream (`app/(app)/app/phones/[id]/actions/route.ts`)

- `AgentOverlay` (`components/phone/agent-overlay.tsx`) opens it while `live` is true and the tab is visible. It closes it when the tab is hidden.
- At each connection (each 270 s), the route does 4 things before the first message:
  1. A session check (`getSession`).
  2. `findPhone` (one Turso read).
  3. `readDisplay`: one runner call, `adb shell wm size`, with a 10 s timeout. A failure gives `display: null`.
  4. `latestEventId`: `max(id)` of the phone's events. This is the start cursor, so old actions are not shown again.
- Then it reads `readAgentActions` (one Turso query that also checks the session) every **400 ms**, or every **1.5 s** after 30 s with no action.
- Each message is `{ display, actions: [{ id, at, action, note? }] }`.

### 1.2 The `/app/events` stream (`lib/phone/dashboard-events.ts`)

- `PhoneRefresh` (`components/phone/phone-mutations.tsx`) opens it on `/app` and on `/app/phones/[id]`.
- It reads one cheap row (session check plus `user_changes`) every **1.5 s**, or every **4 s** after 60 s with no change.
- A full snapshot read happens only when `user_changes.version` changed.

### 1.3 Important fact: an agent action already reaches `/app/events`

- `recordPhoneAdb` inserts a row in `events`.
- The trigger `dashboard_event_insert` raises `user_changes.version` for each insert.
- So each agent adb call already makes `/app/events` read a full snapshot. The snapshot holds `max(events.id)`, so it changes. So `shownVersion` moves, and `PhoneRefresh` calls `router.refresh()` (at most once each second).
- Result: today, during agent work, the page does a full server render for each agent call. That is the cost for fix 4, not fix 2. But it shows that `/app/events` already "wakes up" on each action. Fix 2 only needs to put the action data in the message that is already sent.

### 1.4 Who reads the display size

- Only `AgentOverlay`. It uses `display` to place the tap circle and the swipe line on the video. With `display: null`, a tap or swipe shows as a chip ("Tap", "Swipe") and not as a mark on the screen.
- `content/open/open.ps1` and `open.sh` read `wm size` on the laptop. They are not affected.

## 2. Cost now

- 12 h sample: `/actions` 26 s Active CPU, 109 connections.
- Each connection: one session check, one `findPhone`, one runner call (`wm size`), one `max(id)`.
- Quiet tab: 40 reads each minute (one each 1.5 s), all with the answer "no new action".
- 26 s / 12 h is about **0.43 h each month**. This is the most that fix 2 can save. (My earlier note said 0.5 to 0.8 h. That was too high.)

## 3. Proposed design

### 3.1 Agent actions in the `/app/events` message

1. The phone page opens `/app/events?phone=<id>`. The dashboard page `/app` opens `/app/events` with no parameter, as now. It gets no actions.
2. When the route gets `phone`, the reader:
   - Checks that the phone belongs to the session user, one time at connection (the same rule as `findPhone`).
   - Seeds the action cursor with `latestEventId`, as now.
   - Reads actions **only when `user_changes.version` changed**. Each adb insert raises the version, so no action is missed. A quiet tab does no extra read.
   - Adds `actions: [...]` to the message. With no new actions, `actions` is `[]`.
3. `PhoneRefresh` sends a new window event `emuly:actions` with the list. It does this before the `router.refresh()` call.
4. `AgentOverlay` listens to `emuly:actions` and stops opening its own `EventSource`. The rest (the video delay, the 1.5 s mark life, the chips) stays the same.
5. The overlay ignores an action id that it already showed. This protects against a repeat after a reconnect.
6. The `/actions` route is deleted after the new path works.

### 3.2 Keep the same speed while an agent works

The risk: `/actions` reads every 400 ms, but `/app/events` reads every 1.5 s. So a tap mark could show up to 1.1 s later than now, and later than the tap on the video.

The fix: `eventStream` gets a way for the reader to ask for a short delay. The reader asks for **400 ms for 30 s after an agent action**, the same rule as `/actions` today. After that, the old 1.5 s and 4 s rules apply.

- Cost during agent work: one cheap read each 400 ms. This is the same as `/actions` today, but `/app/events` no longer reads at 1.5 s next to it.
- Cost when quiet: 0 extra reads. The `/actions` reads (40 each minute) go away.
- First action after a quiet time: today `/actions` sees it in at most 1.5 s. The merged stream sees it in at most 4 s (the quiet `/app/events` delay). This is the one place where the user can see a change. See section 3.4.

### 3.3 Store the display size in the phone row

- New nullable column `phones.display_size` (text, for example `1080x2400`). This needs a migration, so production must be migrated first.
- **Write:**
  1. Lazy fill: when the reader sends a tap or swipe and the phone has no `display_size`, it reads `wm size` from the runner one time and stores it. This happens once for each phone, not once each 270 s.
  2. When an agent runs `adb shell wm size <W>x<H>` or `wm size reset`, `recordPhoneAdb` clears the column. The next tap fills it again.
  3. On phone delete, the row goes away (soft delete keeps the row, the column has no secret).
- **Read:** the reader sends `display` once for each phone in the message, next to the actions.
- A runner failure gives `display: null`, the same as now. The next tap tries again, at most once each 60 s, so a broken runner does not get a call for each tap.

### 3.4 Decision for you: the first action after a quiet time

| Option | Delay of the first mark after 60 s of quiet | Cost |
|---|---|---|
| A. Accept it | up to 4 s (now up to 1.5 s) | best saving |
| B. Quiet delay 1.5 s on the phone page only | up to 1.5 s (same as now) | about 25 extra cheap reads each minute on a quiet phone tab, so about half the saving goes away |

Decision (29 Nov 2026): **B**. A 4 s delay is too long. The phone page stream reads every 1.5 s when quiet, but only while the phone is running and the tab is visible. The `/app` dashboard keeps 4 s. Target: the first mark shows within 1.5 s, the same as now.

Cost with B, quiet phone tab, each minute:
- Now: `/app/events` 15 reads + `/actions` 40 reads + one `wm size` runner call and two connection setups each 270 s.
- After: one stream, 40 cheap reads, no runner call, one connection setup each 270 s.
- So about 27% fewer reads, half the connection setups, and no `wm size` calls.

## 4. Edge cases

| # | Case | Expected |
|---|---|---|
| A1 | Agent taps, swipes, types, presses keys, installs, takes a screenshot | Same marks and chips as now, at the same place |
| A2 | Burst: 60 actions in 2 s | All shown in order. The 50-row limit reads again in the next tick |
| A3 | Actions from before the page opened | Not shown (cursor at connection), as now |
| A4 | Reconnect each 270 s, and network loss | No repeat (id check). Actions in the short reconnect gap are lost, as now |
| A5 | Tab hidden, then visible | No actions while hidden, as now. Stream opens again on visible |
| A6 | `live` is false (phone stopped or booting) | Overlay ignores actions, as now |
| A7 | Two tabs on one phone | Both show the marks |
| A8 | Two phones in two tabs | Each tab shows only its own phone |
| A9 | `?phone=` of another user's phone, or a bad id | 404, as now. No action of another user is ever read |
| A10 | Session ends or the user is blocked | Stream closes, as now |
| A11 | `PhoneRefresh` is not shown (sync error, not `other`) | Today the overlay still has its own stream. **The new code must keep a stream for actions in this case.** Plan: the phone page always opens `/app/events?phone=`, and only the page refresh is off when there is a sync error |
| A12 | `/app` dashboard page | No `phone` parameter, no actions read, no change |
| A13 | Display size unknown, or runner down | Tap and swipe show as chips, as now. Retry at most once each 60 s |
| A14 | Agent changes `wm size` | Column cleared, the next tap reads the new size. Today a new size shows only after the next 270 s reconnect, so this is better |
| A15 | Rotation | Not handled now (the comment in the route says so). No change |
| A16 | Failed adb call (exit not 0) | No `action` in meta, so no mark, as now |
| A17 | Corrupt `meta` | `asAgentAction` drops it, as now |
| A18 | Install push or links push in the same tick | One message holds all. Install and links code does not change |
| A19 | Old page still open during deploy (calls `/actions`) | Keep the `/actions` route for one deploy, or accept a 404 (the overlay then shows nothing until the page reloads). Recommendation: delete it; an old page reloads on the next deploy refresh |
| A20 | Production not migrated | A read of `display_size` fails. So migrate first |

## 5. How we prove that the user sees no change

1. **Same marks.** A harness inserts the same list of agent actions (taps, swipes, text, keys, install, screenshot, a burst of 60) on a test phone. A probe in the page records each mark: type, place in pixels, and time. Run on the old code and on the new code. The lists must match.
2. **Delay.** For each action: time the mark shows, minus the `ts` of the event row. Before and after, for the first action after 60 s of quiet and for actions during work. Target: during work, the mean is the same within 0.2 s.
3. **Request count.** Network log, 10 min, one open phone tab, no agent: `/actions` connections from about 3 to 0, and `/app/events` reads the same as before. Then 2 min of agent work: the count of Turso reads in the server log.
4. **Display.** One `wm size` runner call for each phone in the whole test, not one each 270 s. Then `wm size 720x1280` by an agent: the next tap mark uses the new size.
5. **Real phone** through the Funnel: an agent taps on `phone-bright-fox`. Screenshots of the marks, before and after.
6. **Unit tests:** the reader (actions only with `phone`, only after a version change, cursor, other user), the delay hint in `eventStream`, the `wm size` clear rule, and the overlay id check.
7. `pnpm lint`, `pnpm test`, `pnpm build`.

## 6. Expected gain

- `/actions` used 26 s in 12 h. After: 0 for this route. During agent work, `/app/events` reads at 400 ms instead of 1.5 s, which adds back a small part.
- With option B: about **0.2 to 0.3 h each month** (5 to 8% of the 4 h limit). The measured run gives the real number.
- Fix 4 (fewer `router.refresh()` calls) is the bigger saving for agent work, because each agent call makes a full page render today (section 1.3).

## 7. Needs production migration

`phones.display_size` is a new column. Migrate production before this code goes live. No runner change, so no `RUNNER_VERSION` change.
