# Test report: agent actions in the dashboard stream (fix 2)

Date: 29 Nov 2026, about 12:10 to 12:25 IST. Plan: `docs/actions-into-events-plan.md`.

## 1. Setup

- Local dev server on `localhost:4321` with `EMULY_MOCK=1` (the poller is off, so it does not delete the fake phones).
- `fixture.ts.txt`: `phone-act-a` and `phone-act-b` (user 3, running), `phone-act-other` (user 2).
- `harness.ts.txt` inserts agent adb rows the same way `recordPhoneAdb` does: 70 s quiet, one action, then 10 actions 1 s apart, one action on phone b, one on another user's phone, then a burst of 60 actions in about 2 s.
- A probe in the page records each mark that `AgentOverlay` adds, with the time (`marks-before.json`, `marks-after.json`). The harness and the browser use the same clock.
- **Before** = the old code (`git stash`), with its own `/actions` stream. **After** = the new code.
- The fake phone has no codespace, so the video shows "Connecting to the screen...". The marks draw on top of it.

## 2. Delay: mark shown minus the event row time

| Action | Before | After |
|---|---|---|
| First action after 70 s of quiet | 1.26 s | 1.08 s |
| Mean of 9 actions during work | 0.18 s | 0.23 s |
| Max during work | 0.29 s | 0.32 s |

Both stay inside the 1.5 s and 400 ms read rules. The difference during work (0.05 s) is inside the 400 ms read tick.

## 3. Same marks

| Check | Result |
|---|---|
| Labels in order: Tap, Swipe, Typing, Back, Home, Recent, Installing app, Taking screenshot, note "Open settings", Key press | Same in both runs. In the after run, the "Open settings" row was not written (a local SQLite lock in the test tool), so it has no mark. This is a harness error, not a code error |
| Burst of 60 | Both runs showed chips up to "burst 59", in order (A2) |
| Action on phone b, action of another user | Not shown in either run (A8, A9) |
| Tap and swipe with `display_size = 1080x2400`, layer 244 x 488 px | Tap at 122, 244 px; swipe from 122, 366 px. These are the exact scaled values (A1) |
| `/app/events?phone=` for another user's phone, and a bad id | 404 (A9) |
| Requests to `/app/phones/[id]/actions` in the after run | 0 |

## 4. Automated checks

`pnpm lint` passes. `pnpm test`: 713 tests, 702 pass, 0 fail, 11 skipped. `pnpm build` passes.

## 5. Not tested yet

- A real phone through the Funnel (needs your OK).
- The `wm size` clear in `recordPhoneAdb` on a real runner. The rule is unit tested.
- Production is not migrated. It needs `phones.display_size` before this code goes live.

## 6. Real phone (29 Nov 2026, about 12:20 to 12:35 IST)

**Setup:** `phone-bright-fox` (runner 43), a real codespace. The local dev server ran with `EMULY_BASE_URL` set to the Tailscale Funnel URL and `EMULY_DIAGNOSTICS=1`. Real agent calls went to `POST /v1/phones/phone-bright-fox/adb`. The video was live. The Funnel was closed and the phone was stopped after the test.

### Delay: mark shown minus the event row time

| Action | Delay |
|---|---|
| Home, first action after the page opened | 1.19 s |
| Tap after 70 s of quiet (includes the one-time `wm size` runner call) | 1.49 s |
| Swipe, Back, Typing, Home, Tap during work | 0.12, 0.34, 0.28, 0.25, 0.22 s (mean 0.24 s) |

These numbers include the delay that the overlay adds on purpose, so that each mark lines up with the video.

### Display size

- The first tap filled `phones.display_size = 720x1440` with one runner call. The marks were placed exactly: tap 540, 1200 → 183, 406.7 px on a 244 x 488 px layer.
- **Bug found and fixed:** after an agent ran `wm size 600x1200`, the column was cleared, but the reader did not read the size again for 60 s. That wait was meant only for a runner that failed. So taps showed as chips for up to 60 s. Fix: the wait is reset after a successful read (`lib/phone/dashboard-events.ts`), with a unit test.
- After the fix: `wm size 600x1200` → null → the next tap stores `600x1200` → `wm size reset` → null → the next tap stores `720x1440`. All three tap marks landed at the exact centre of the screen.
- Requests to `/actions`: 0. One `/app/events?phone=` stream for each page view.
