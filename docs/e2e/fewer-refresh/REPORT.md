# Test report: fewer full page renders (fix 4)

Date: 29 Nov 2026, about 12:30 to 13:25 IST. Plan: `docs/fewer-refresh-plan.md`.

## 1. Setup

- Local dev server on `localhost:4321` with `EMULY_MOCK=1` and `EMULY_DIAGNOSTICS=1`.
- `fixture.ts.txt`: fake phone `phone-rf-a` (user 3) with no codespace.
- `harness.ts.txt`: `adb` writes 20 agent adb rows 1 s apart, plus `last_activity_at` at most each 30 s
  (like `recordPhoneAdb` and `activity.mark`). `startstop` walks stopping → stopped → pending → booting →
  running/booting → ready with the event rows.
- A probe in the page counts `?_rsc=` requests (one full server render each), `emuly:changed`,
  `emuly:log` rows and `screen.png` fetches. The dev server does not log page requests, so the probe is the count.
- The browser pane is often hidden. The probe overrides `document.hidden`. A background tab holds back its
  stream, so the `/app` counts were taken with that tab in front.

## 2. Render counts, before → after (fake phone)

| Case | Before | After |
|---|---|---|
| 20 agent adb calls, phone page | 11 | **0** |
| 20 agent adb calls, `/app` | renders | **0** |
| Window focus | 1 | **0** |
| Tab hide and show, no change | 1 | **0** |
| Quiet 10.3 min with pane hides (phone page + `/app`) | 2 + 5 | 0 (the hide/show path above) |
| Plain 270 s stream rotation | 0 | 0 |
| Stop and start, phone page | 6 | 6 (needed) |
| Stop and start, `/app` | — | 6 (needed), plus 4 card `screen.png` |
| Sync error appears | render | 1 render, the error shows |
| Change during a short hide | render | 1 render on show, correct data |
| Hide longer than 5 min, no change | 1 | 1 (keeps the `/app` hours fresh) |
| Phone deleted | render | 1 render, "not found" page |

## 3. Log freshness

A new Log row now comes in the stream, with no render.

| | Delay from row write to row in the page |
|---|---|
| Fake phone, 20 rows | mean 216 ms, max 589 ms |
| Real phone, 11 rows during work | mean 200 ms |
| Real phone, first row after quiet | 1381 ms (the 1.5 s read while the phone runs) |

Before, a row showed only after a full render: one render each 1–2 s during agent work.

## 4. Real phone (`phone-bright-fox`, runner 43, Funnel on 8443)

| Check | Result |
|---|---|
| Start (stopped → ready) | 5 renders (needed) |
| 12 agent adb calls (taps, swipes, keys) | **0 renders**; 12 `emuly:log` rows and 12 agent marks, each once |
| Focus, then a 3 s hide and show | 0 renders |
| Stop | 4 renders (needed), page shows "Phone stopped" |

Screenshot: `real-phone-live-log.jpg`. Raw calls: `real-adb.jsonl`.

## 5. Found and fixed during the test

- A second hidden event reset the hide time, so a long hide gave no render. Now `hiddenAt ??= now` keeps the first time.

## 6. Automated checks

`pnpm lint` passes. `pnpm test`: 719 tests, 708 pass, 0 fail, 11 skipped. `pnpm build` passes. No CRLF.

## 7. Expected saving

12 h sample: phone page 37 s, `/app` 19 s → about 0.93 h/month. The removed renders (agent rows,
`last_activity_at`, focus, short hides) are most of these. **Estimate 0.55–0.75 h/month**, plus fewer
`screen.png` calls. Check with a new 12 h sample of the same two routes after deploy.
