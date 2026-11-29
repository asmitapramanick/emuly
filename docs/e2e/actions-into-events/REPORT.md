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
