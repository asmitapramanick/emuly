# PR 56 production test (emuly.xyz)

Date: 3 Dec 2026, 05:05–05:50 IST. Account: ditipriya02 (test account). Phone: phone-gentle-wombat (generic, runner 56).
Main: 77d9fa8 (merge of PR 56). Vercel deploy Ready. OCI scheduler redeployed to 77d9fa8 at 05:07 IST.

## Results

| Area | Case | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|
| 0 Setup | Merge live | main has af033e1 | 77d9fa8 contains af033e1; Vercel "Deployment has completed" | PASS | `git merge-base`, GitHub status |
| 0 Setup | Runner 56 | /health 56 | `apps/update` → `{"status":"ready"}`; scheduler log "runner 49 -> 56 … Android kept running" (4 phones) | PASS | scheduler journal |
| 1 Basic | Cold boot from web UI | ready, no error | +5 s android_setup, +9 s codespace_starting, +14 s android_setup, +44 s emulator_booting, +106 s ready | PASS (stage flicker, bug 4) | poll log |
| 1 Basic | Setup timeout 30 min | normal boot does not trip it | Two boots reached ready in 106 s and ~110 s; no 'error' state | PASS (code read) | phone-mutations.ts:278 |
| 1 Basic | API stop / start | stopped / ready | stop 56 s; start: ready ~110 s, same stage flicker | PASS | poll log |
| 1 Basic | Live video | direct first | first ticket `relay=0`; page "Live", 4–14 fps | PASS | network list |
| 1 Basic | Relay fallback (block *.app.github.dev), reload memory, offline/online | relay=1, remembered | Not run: the built-in browser cannot block a host | NOT RUN | — |
| 1 Basic | Browser tap, swipe | phone reacts | Home tap and swipe work | PASS | home.png |
| 1 Basic | Browser typing | text reaches phone | single key presses work; text input without key events (pane `type`) is lost | FAIL (bug 5, old) | /ui text "emuly" |
| 1 Basic | Rotate | video rotates | no rotate control on the page; `user_rotation 1` had no effect | NOT RUN | — |
| 1 Basic | screenshot, /ui, logcat, push/pull | work | all 200; pull bytes = push bytes | PASS | — |
| 1 Basic | Install APK: CLI | Success | `route adb/upload`, "Success" | PASS | — |
| 1 Basic | Install APK: app-installs | succeeded | 2 chunks, succeeded in 23 s | PASS | op 5fdcb4bd |
| 1 Basic | agent-device | route answers | GET agent-device 200 (v0.21.36); CLI not installed here, so no actions | PARTIAL | — |
| 1 Basic | apps/open all 26 launcher apps | foreground = app | 15 match; 8 show a permission dialog or a Google sign-in screen (Android, not Emuly); camera2 and stk exit at once (ok:true, other app in front) | PASS with notes | — |
| 1 Basic | apps/open Google app | opens | 409 `no_launcher` | FAIL (bug 1) | resolve-activity → ResolverActivity |
| 1 Basic | restart / clear_data | restarted / cleared | `restarted:true` (Notes); `cleared:true` (Fossify Math, approved) | PASS | — |
| 1 Basic | Errors | 404 / 409 / 400 | not_installed 404, no_launcher 409, invalid 400 | PASS | — |
| 1 Basic | Slow start 30 s → 409 | 409 launch_failed | Not forced; code at apps.mjs:367-368 | PASS (code) | — |
| 2 Hints | am start (args) | use_apps_open | use_apps_open | PASS | — |
| 2 Hints | cmd activity start-activity, monkey | use_apps_open | use_apps_open (fresh caller) | PASS | — |
| 2 Hints | am start-foreground-service | none | none | PASS | — |
| 2 Hints | install @file0 (multipart) | use_app_installs | none, not on the next reply either | FAIL (bug 2) | — |
| 2 Hints | nc, cmd connectivity | use_links | use_links | PASS | — |
| 2 Hints | base64 | use_pull | use_pull (exit 1 too) | PASS | — |
| 2 Hints | cat binary | X-Emuly-Output: binary, use_pull | header set; reply > 64 KB unchanged; use_pull in next JSON | PASS | — |
| 2 Hints | exec-out screencap | header, then next JSON | X-Emuly-Hint headers; next JSON has use_screenshot_route; also flushed into GET /ui | PASS | — |
| 2 Hints | input tap | tap_by_element | tap_by_element | PASS | — |
| 2 Hints | am start; screencap -p | only use_apps_open | reply > 64 KB unchanged; next JSON has only use_apps_open | PASS | — |
| 2 Hints | sh -c '…am start…' | use_apps_open | use_apps_open | PASS | — |
| 2 Hints | echo 'am start' | none | none | PASS | — |
| 2 Hints | 10-min dedupe | once | second am start in 10 min had no hint | PASS | — |
| 2 Hints | X-Emuly-Hints: off | none | none | PASS | — |
| 2 Hints | bad key 401 | no hint, no crash | 401 JSON, no hints | PASS | — |
| 2 Hints | session cookie | none | callerKey needs Bearer (agent-hints.ts:200) | PASS (code) | — |
| 2 Hints | failed command, tap/screenshot rules | no tap hint on failure | `input tap 99999 x` exit 255 got tap_by_element: "failed" means HTTP error, not exit code | NOTE | agent-hints.ts:150 |
| 2 Hints | existing `hints` field | kept | code: agent-hints.ts:102 | PASS (code) | — |
| 3 Input | plain, password, parts, %s, non-ASCII, >500, 'héllo' | exact | exact, report matches | PASS | /ui |
| 3 Input | shell characters with \ ' " | exact, no command run | screen shows exact text, no command ran | PASS | shellchars.png |
| 3 Input | 'it'\''s', 'it'"'"'s', "a b", a\&b | already escaped | exact, note "Already escaped" | PASS | — |
| 3 Input | hello world\!, 'a' and 'b' | escaped, literal | literal | PASS | — |
| 3 Input | '' | no report | no report, nothing typed | PASS | — |
| 3 Input | one-string form; with ; | fixed; run as sent | fixed; ran as sent (stdout "ran") | PASS | — |
| 3 Input | line break | rejected | 400 invalid_input | PASS | — |
| 3 Input | ["text","Grüße 👋"] | works | exact | PASS | — |
| 3 Input | /ui shows text with " | text in tree | text missing from /ui | FAIL (bug 3, old) | raw XML text='a"b c' |
| 4 Screens | two parallel GET /screenshot; adb screencap + GET | same image | same hash | PASS | — |
| 4 Screens | fresh after adb tap, typing, keyevent | NEW | NEW every time; tap shows "784" at once | PASS | after-tap.png |
| 4 Screens | fresh after browser (scrcpy) tap | NEW | Home screen at once | PASS | home.png |
| 4 Screens | right after boot + browser swipe | image | first call 504 timeout, next 16.5 s (phone 1 min after boot) | NOTE | — |
| 5 Page | stream tickets | relay=0 first, no relay ticket if direct works | relay=0 first, but the PNG preview asks a relay ticket on every open | FAIL (bug 6, speed) | network list |
| 5 Page | timing POST batching | ~60 s, 204, ageMs | POSTs at 110 s and 228 s, 204; ageMs in code | PASS | — |
| 5 Page | console errors | none | none on /app and phone page | PASS | — |
| 5 Page | idle close / reopen | close after 10 min | see "Idle test" below | — | — |
| 6 Logs | Vercel errors, 5xx, EMULY_REASON, CoordinationBusyError | none | 0 in 45 min | PASS | vercel logs |
| 6 Logs | scheduler errors | none | 0 since restart (32 before, old copy) | PASS | journal |

## Bugs

1. **apps/open says `no_launcher` for an app with two launcher activities** (new in PR 56).
   `phone/runner/apps.mjs:356-359`. `resolve-activity` returns `android/com.android.internal.app.ResolverActivity` for the Google app
   (`.VoiceSearchActivity` and `.SearchActivity`). Fix: when the result is not in the package, run
   `cmd package query-activities --components … LAUNCHER`, keep lines that start with `<package>/`, and use the first one.
2. **Multipart `install` never gets `use_app_installs`** (new in PR 56).
   `lib/agent-hints.ts:186-189`: `readAdbBody` reads only JSON bodies, so `args` is empty for multipart, and the rule at line 135 cannot match.
   Fix: for `multipart/form-data` up to the Vercel limit, read only the `args` field (`(await request.clone().formData()).get("args")`), or let the adb route pass its parsed args to `finish`.
3. **/ui drops text that has a double quote** (older code).
   `phone/runner/ui-tree.mjs:30`. uiautomator writes `text='a"b c'` with single quotes. The regex reads only `"…"`.
   Fix: `/([\w-]+)=(?:"([^"]*)"|'([^']*)')/g`, value `decode(dq ?? sq)`. Needs a RUNNER_VERSION raise.
4. **Boot stage goes backward** (older code, 29 Nov).
   `lib/phone/phone-stage.ts:36`. A start writes `START_PENDING_DETAIL` (phone-mutations.ts:570), and any detail shows as `android_setup`.
   Fix: `phone.state_detail && phone.state_detail !== START_PENDING_DETAIL ? "android_setup" : "codespace_starting"`.
5. **Browser text input without key events is lost** (older code).
   `components/phone/phone-screen.tsx:312-326` reads only `keydown` and `paste`. IME text, phone keyboards, dictation and automation `insertText` do nothing.
   Fix: handle `beforeinput` with `inputType` `insertText`/`insertCompositionText`, and send `event.data` the same way as paste.
6. **The relay ticket is still made on every page open** (speed, PR 56 goal).
   `components/phone/png-connection.ts:10` asks `stream-ticket` with no `relay=0`, so `lib/phone/phone-stream-api.ts:56` makes the relay ticket (two Turso writes) while the video tries direct.
   Fix: start the PNG preview only after the direct attempt fails or after a short delay, or let it use the direct port too.

## Notes (not bugs)

- Hint "on errors" means a non-2xx HTTP reply. A command with exit code 255 still counts as success, so it gets the tap hint.
- A big binary JSON reply carries no hint header. The hint comes with the next small JSON reply, as designed.
- `GET /agent-device` prints a phone-scoped proxy token in its reply. That is by design, but agents' logs keep it.
- The first test run had wrong backslash cases. The cause was my shell write, not Emuly. The table shows the rerun.
