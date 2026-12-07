# TalkBack local test

Date: 5 to 6 Dec 2026. Server: localhost:4321 (`pnpm dev`). Account: ditipriya02 (test account). Phone: phone-bright-fox (generic, Android 16, `sdk_gphone64_x86_64-userdebug`). Runner 65.

Plan and Phase 0 results: `docs/talkback-plan.md`.

## Results

| # | Case | Pass when | Result |
|---|---|---|---|
| 1 | `{"action":"on"}` | 200, `speech_text` true, engine eSpeak NG | PASS: `speech_text` true, `com.reecedunn.espeak`, 1174 ms |
| 2 | `next` three times in Settings | Each reply has the item TalkBack said | PASS: "Google. Services & preferences. 2 of 26. In list. 26 items", then items 4 and 5, about 550 ms each |
| 3 | `previous` | The item before | PASS: "Network & internet. Mobile, Wi‑Fi, hotspot. 4 of 26" |
| 4 | `scroll_forward`, `scroll_back` | The list moves | PASS: screenshots show the list moved both ways. `spoken` is null: TalkBack says nothing on a scroll |
| 5 | `focus` with a tap point from `GET /ui` | Focus moves there and the reply says it | PASS: "Encryption & credentials. More security & privacy. 1 of 2..." |
| 6 | `activate` | The focused item opens | PASS: Settings search opened |
| 7 | `back`, `home` | Leaves the screen | PASS |
| 8 | `status` | On, engine, last spoken text | PASS |
| 9 | Bad action; `focus` off the screen | 400 `invalid_input` with the reason | PASS: action list; "x and y must be on the screen (720x1440)" |
| 10 | `off`, then `next` | 409 `talkback_off` with a `fix` to turn it on | PASS |
| 11 | Hint: `settings get secure enabled_accessibility_services` through `/adb` | `hints` has `use_talkback_route` | PASS. Refused `emu event send` is covered by `lib/agent-hints.test.ts` (the live call came within the 10 min limit, so no second hint) |
| 12 | `GET /v1?route=POST /v1/phones/{id}/talkback`, `GET /v1` | Full route; index lists it | PASS |
| 13 | `emuly talkback phone-bright-fox status` | Same JSON as the route | PASS |
| 14 | New boot with no eSpeak NG | Boot installs it and sets it as the engine | PASS: installed 51 s after Android started, after the phone was already ready. So boot now only installs; `on` unpacks the voice data |
| 16 | `on` inside Settings with no eSpeak voice data (`pm clear`) | Voice data unpacked; Settings stays in front | PASS: 4548 ms; Settings in front; next `next` spoke |
| 17 | `input tap` through `/adb` with TalkBack on, then off | On: reply has `talkback_on` true and hint `use_talkback_route`. Off: `tap_by_element` | PASS (runner 67) |
| 15 | 20 `next` steps (S7) | Median under 500 ms | PASS: runner median 405 ms; about 900 ms end to end from the laptop |

## Found in the test

- `input swipe` and `/dev/input` writes do not reach TalkBack. Only console `event send` works.
- TalkBack logs speech only at the verbose log level, a setting in its own preferences. `on` writes it once with `su 0`.
- TalkBack's log tag holds a space, so the reader filters by pid, not by tag.
- The console rejects `SYN_REPORT` by name: lines end with `EV_SYN:0:0`.
- The "Double-tap to activate" hint comes about 1 s after a step, so it went into the next reply. Hint lines are now dropped.
- `pidof` exits 1 when TalkBack is not running, which failed the whole shell call. Fixed with `|| true`.
- Boot can end after the phone shows ready, so the boot step must not open an activity or press a key.
- The local dev server keeps the old runner link in memory after a change to `lib/phone/phone-link.ts`: restart `pnpm dev`.

## Not tested

- Audio in a screen recording.
- A fresh agent with no skill.
- A phone created after this change (setup download of the APK on a new codespace). Case 14 tests the boot install on an existing codespace.
