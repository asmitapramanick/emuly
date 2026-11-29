# Fix 4: fewer full page renders (plan)

Status: built and tested (docs/e2e/fewer-refresh/REPORT.md).

## Goal

The phone page (`/app/phones/[id]`) and the dashboard (`/app`) render again on the server only when
something they show changed. The user sees the same data at the same speed or faster.

## Findings

### Who calls `router.refresh()`

| Caller | When |
|---|---|
| `PhoneRefresh` (`components/phone/phone-mutations.tsx`) | the stream `version` changed; an unknown message; every 30 s while not "healthy"; each `visibilitychange`; each window `focus` |
| `PhoneScreen` (`components/phone/phone-screen.tsx:162`) | the video reports the phone stopped (needed, keep) |
| `SyncNotice` (`components/shell/sync-notice.tsx`) | GitHub busy countdown ends, or the user clicks Retry (needed, keep) |

The server actions call `revalidatePath` only after a user action. They are not in scope.

### What moves the version

`bumpDashboardVersion` triggers in `lib/data/migrations.ts` raise `user_changes.version` on:

| Trigger | Shown on the phone page | Shown on `/app` |
|---|---|---|
| `phones` insert, delete, or update of 18 columns | yes, except `last_activity_at` | yes, except `last_activity_at` |
| `phone_keeps`, failed `phone_setup_attempts` | yes | yes |
| `user_syncs.error` | yes | yes |
| **every `events` insert, delete, update** | only rows of **this** phone, in the Log tab | **no, never** |

`dashboard-events.ts` sends `version` only when the snapshot JSON changed. But the snapshot holds
`max(events.id)` of the whole user and `last_activity_at`. So:

- Each agent adb call (one `events` row) renders the phone page **and** `/app`.
- An agent on phone B renders the page of phone A.
- `last_activity_at` (written up to once each 30 s per phone in use) renders both pages, but no page shows it.

### What one render costs

Phone page: `requireUser`, `findPhone`, `lastSyncError`, `phoneEvents` (50 rows), `listPhones`,
`streamQuality`, plus `syncPhoneStateLater` (a GitHub sync check in `after()`, at most once each 15 s).
`/app`: `requireUser`, `chosenPlan`, `lastSyncError`, `listPhones`, `readAccountUsage`, the same sync
check, and an `emuly:changed` event that makes **each phone card fetch `screen.png` again** (one more
function call and one runner call per card).

### Ground truth (local, fake phone `phone-rf-a`, browser probe on `?_rsc=` requests)

| Case | Phone page renders | `/app` renders | Data on screen changed? |
|---|---|---|---|
| 20 agent adb calls, 1 s apart | 11 (115 ms mean) | (same path) | only the Log tab |
| Window focus | 1 | — | no |
| Tab hide, then show | 1, plus 1 stream reconnect | — | no |
| Phone stop, then start (6 state steps) | 6 | — | yes, all needed |
| Quiet tab, 10.3 min (pane hidden and shown a few times) | 2 | 5 | **no (0 version changes)** |
| Plain 270 s stream rotation | 0 | — | no |

Cause of the quiet renders (checked with an `EventSource` wrapper): each one comes from a real
`visibilitychange` (the browser pane was hidden and shown). `connect()` opens a new stream and
`refresh()` renders in the same ms. The plain 270 s rotation does **not** render: two stream ends
273 s apart (580 s, 853 s) had no render, because `last` survives the reconnect. So audit item 17's
reconnect part is already fixed; the waste is the show and focus refresh.

## Design

### 1. The server sends a view key, not a counter (`lib/phone/dashboard-events.ts`)

- The counter stays the cheap "read again" signal. Nothing changes in the triggers (no migration).
- The page sees `version` = a 32-bit hash of only what it shows:
  phones without `last_activity_at`, plus `syncError`. No `max(events.id)`.
- The same data gives the same hash on every stream. So a reconnect (270 s, tab show) never renders.
- It stays a number, so open tabs with the old client keep working during the deploy.

### 2. The phone stream carries new Log rows

- The phone stream (`?phone=`) already reads that phone's `events` with a cursor for agent actions.
  It also sends `log`: new rows of this phone, in the `LogRow` shape of `phoneEvents`.
- A small client wrapper around `LogFeed` adds them to the top and keeps 50 rows, only on the Log tab.
- Another tab, or a tab change, is a navigation, so it renders fresh as now.

### 3. The client renders only on a real change (`PhoneRefresh`)

- Remove the `focus` refresh. The stream is open while the tab shows.
- On tab show: reconnect. The first message is compared with the last hash. Render only if it differs.
- After a hide longer than 5 min: render once on show. This keeps data outside the hash fresh
  (`/app` hours strip from `readAccountUsage`).
- The page sends its own hash as a prop. So a change between the render and the stream connect is
  seen (today the first message is dropped, audit item 17).
- The 30 s timer renders only when the stream has had an error for 30 s with no message since.
- An unknown message still renders, as today.
- `emuly:changed` (card previews) fires only on a real change.

## Edge cases

| Case | Today | After |
|---|---|---|
| Agent adb row, Log tab open | row shows after a render (1 s throttle + render) | row comes in the stream (400 ms–1.5 s reads), no render |
| Agent row of another phone | renders this page | nothing |
| Phone state, Android state, error, keep, setup failure | render | render (in hash) |
| Sync error appears or clears | render | render (in hash); `SyncNotice` unchanged |
| Phone deleted | render → not found | render → not found (phones list changes) |
| Two tabs | each renders on each row | each renders only on a real change |
| Long hide (> 5 min) | render on show | render once on show |
| Short hide, no change | render on show | no render |
| Focus from another window | render | no render (stream is live) |
| Stream broken > 30 s | render each 30 s | same |
| Old tab with old client during deploy | — | `version` is still a number; it renders a little more, never less |
| Hash collision (1 in 4 billion) | — | one missed render until the next change |

## How we prove nothing changes for the user

1. Same harness, before and after: the counts in the table above. Target: adb 20 → 0 renders,
   focus 1 → 0, short hide 1 → 0, quiet 10 min 7 → 0, stop/start 6 → 6.
2. Log freshness: the time from the `events` insert to the row in the DOM, before and after
   (must be the same or faster).
3. Browser checks: state change shows; sync error shows; deleted phone gives not found; two tabs;
   hide 6 min then show renders once; agent overlay marks still exact.
4. Unit tests: the hash ignores `last_activity_at` and events; the `log` cursor sends each row once.
5. Real phone (`phone-bright-fox`, runner 43, Funnel on 8443) for one agent run.
6. `pnpm lint`, `pnpm test`, `pnpm build`, CRLF check.

## Expected savings

12 h sample: phone page 37 s, `/app` 19 s → about 0.93 h/month. Agent rows, `last_activity_at`,
focus, show and quiet reconnects are most of these renders; state changes and first loads stay.
**Estimate: 0.55–0.75 h/month**, plus fewer `screen.png` calls on `/app`.
Check after deploy with a new 12 h sample of the same two routes.
