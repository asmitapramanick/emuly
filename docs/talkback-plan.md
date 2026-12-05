# TalkBack plan

Issue: [codewarnab/emuly#62](https://github.com/codewarnab/emuly/issues/62). Roadmap: [Test apps with TalkBack](https://emuly.userjot.com/feedback/p/test-apps-with-talkback) (in progress).
Date: 5 Dec 2026. Branch: `dev`. All work and all tests are local (localhost:4321, test account). Nothing goes to `main` until the local test passes and you approve the diff.

## Goal

An agent tests an app with TalkBack in a few simple calls:

```
POST /v1/phones/<id>/talkback {"action":"on"}
POST /v1/phones/<id>/talkback {"action":"next"}
→ {"spoken":"Sign in, button, double-tap to activate","focus":{"text":"Sign in","bounds":[...],"tap":[x,y]},"ms":420}
```

The phone speaks out loud through eSpeak NG, and recordings include the speech.

## The two problems

1. **Agents cannot drive TalkBack.** TalkBack moves its focus only for touches from a real input device. `input tap/swipe` and scrcpy send injected events, so TalkBack ignores them. The runner allowlist blocks the raw `emu event send`, and it must stay blocked.
2. **TalkBack does not speak.** The Google speech engine in the image (`/product/app/GoogleTTS`, Nov 2024) fails to load its voice files on Android 16 ("Failed to load pipeline definitions", error -4). Nobody signs in to Play, so it never updates. We may not ship a newer Google APK (SDK and GMS licenses).

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Speech engine | eSpeak NG, the default on every phone | Open source (GPL-3.0), small, instant, x86_64, no network |
| Touch path | Emulator console `event send` on the virtual multitouch screen, only from the runner | Real device events. Agents never touch the raw console |
| API shape | One route: `POST /v1/phones/<id>/talkback {action}` | One thing to learn. Gestures are inside the runner |
| Console link | One kept-open console socket in the runner | One `adb emu` per event costs a process and an auth each time |
| Spoken text | Read from the log stream, not from a UI dump | A `uiautomator dump` costs about 1 s per step |
| Natural voice | Later, as an option (see "Later") | AI voices run on the CPU and add delay to each step |

## Phase 0: Spike on a local phone (answer these first)

Run on one phone through the local server. Write each answer in this file before Phase 1.

| # | Question | How to check | Pass |
|---|---|---|---|
| S1 | Does TalkBack exist in the image? | `pm list packages \| grep talkback`, `pm path com.google.android.marvin.talkback` | Package found |
| S2 | Do console touches move TalkBack focus? | Turn TalkBack on. Send a swipe right as `event send` multitouch events on the console | Focus moves to the next item |
| S3 | Do double tap and two-finger swipe work? | Same, with timing within 300 ms for double tap | Item activates; list scrolls |
| S4 | What is the touch range? | `getevent -lp` on the virtual touchscreen | Note `ABS_MT_POSITION_X/Y` max |
| S5 | Can we read what TalkBack says? | Try TalkBack's log level setting, then `logcat -s` its tags | Each utterance appears as one log line |
| S6 | Does eSpeak NG install and speak? | Install the pinned APK, `settings put secure tts_default_synth com.reecedunn.espeak` | TalkBack speaks; recording has audio |
| S7 | How fast is it? | Time from the call to the log line, 20 steps | Median under 500 ms |
| S8 | Can we turn TalkBack on with no Settings app? | `settings put secure enabled_accessibility_services ...` and `accessibility_enabled 1` | TalkBack starts, no dialog |

If S2 fails: try the emulator gRPC `sendTouch`. If that fails too, move the `uhid` touchscreen into the runner. Stop and ask before you pick one.
If S5 fails: return the focused node only, from a fast accessibility read. Stop and ask.

## Phase 1: eSpeak NG in every phone

- `phone/scripts/setup.sh`: download one pinned eSpeak NG APK release. Check its SHA-256. Stop the setup step on a mismatch.
- Install it once into the AVD (user data keeps it across cold boots). A stamp file skips the install while the version matches.
- `phone/scripts/boot.sh`, after boot: set `tts_default_synth` to eSpeak NG. Each set is one fast `settings put`, so it is safe on each boot.
- Confirm the APK has an `x86_64` library before we pin it.
- GPL: add eSpeak NG, its license and a link to its source to the notices file and to `docs/`.
- A failed install must not fail the phone. The phone still boots; TalkBack is then silent, and the route says so.

## Phase 2: Runner (`phone/runner/talkback.mjs`)

**Console link**
- Open the console on the emulator port. Authenticate once with the token in `~/.emulator_console_auth_token`. Keep the socket open. Open it again after a boot or an error.
- Send each gesture as few console lines as possible: `event send` takes many events in one line.
- Never pass agent text to the console. The runner builds every line from numbers it checked.

**Gestures (pure functions, unit tested)**
- `tap`, `double_tap`, `long_press`, `swipe(dir)`, `two_finger_swipe(dir)`.
- Input in screen pixels. Scale to the touch range from S4 (read once each boot, then cached).
- Correct timing: about 8 moves for a swipe over 150 ms; double tap gap of 100 ms.

**Actions**

| Action | Gesture | Notes |
|---|---|---|
| `on` / `off` | none | Settings writes. `on` also sets eSpeak NG and the log level |
| `next` / `previous` | swipe right / left | |
| `activate` | double tap | |
| `long_press` | double tap and hold | |
| `scroll_forward` / `scroll_back` | two-finger swipe up / down | |
| `back` / `home` | TalkBack gestures (swipe down-left / up-left) | |
| `focus` | single tap on `x,y` or an `@e` ref | Moves focus to that element |
| `read_all` | `next` until the focus repeats | Cap at 200 items; returns the list |
| `status` | none | On or off, engine, last spoken text |

**Reply**
- `spoken`: the text TalkBack said for this step (from S5).
- `focus`: text, desc, id, bounds and tap point of the focused node, when known.
- `ms`: time for the step.
- Wait for the speech line, or 1.5 s at most, then answer. No fixed sleeps.

**Speed**
- One `logcat` reader runs only while TalkBack is on. It stops with `off` or after 10 min idle.
- No `uiautomator dump` in the normal path.
- Measure each action before release (S7 numbers go in this file).

**Other runner work**
- Route `POST /talkback` in `runner.mjs`. Add `"talkback"` to `/health` capabilities.
- Raise `RUNNER_VERSION` in `phone/runner/contracts.mjs`.
- One action at a time on each phone: a second call waits for the first.

## Phase 3: Server and API

- `lib/phone/phone-link.ts`: add `/talkback` to `RunnerPath` and the allowed list.
- `lib/phone/phone-agent-api.ts`: `talkback(request, id)`. Same checks as `ui`: auth, origin, phone ready, body checked with a fixed action list. An older runner gets `runner_update_required`.
- `app/v1/phones/[id]/talkback/route.ts` with `withApiUsage`.
- `lib/api.ts`: wire it.
- Add the route to `lib/v1-api-spec.ts` (see `docs/api-discovery-plan.md`), so `GET /v1`, `openapi.json` and `V1_ROUTES` include it.
- Activity feed: one short row per action, for example "TalkBack next". Never log the spoken text (it can hold user data).
- `bin/emuly.mjs`: `emuly talkback <phone> <action> [x y | @ref]`.

## Phase 3b: Hint when an agent tries TalkBack the hard way

Agents that do not know the route try other ways first, like the agent in the feedback did. The API sees these calls and adds a hint that points to the route. It uses the existing hint system in `lib/agent-hints.ts`: add one message to `HINTS` and one rule to `RULES`.

**Hint `use_talkback_route`** (short):
"TalkBack: POST /v1/phones/<id>/talkback {\"action\":\"on\"}, then next, previous, activate. Taps through adb do not move TalkBack focus. Each reply gives what TalkBack said."

**Calls that trigger it** (through `/v1/phones/<id>/adb`):

| Call | Example | On errors too |
|---|---|---|
| Turn TalkBack on with settings | `settings put secure enabled_accessibility_services ...talkback...` | no |
| Start or stop TalkBack another way | `am start`/`am startservice` with `talkback`, `cmd accessibility` | no |
| Raw emulator touch | `emu event send ...` (refused) | yes |
| Raw input device | `sendevent`, `hid`, `/dev/uhid`, `/dev/input` | yes |
| Read TalkBack state | `settings get secure enabled_accessibility_services` | no |
| Taps or swipes while TalkBack is on | `input tap`, `input swipe` | no |

- The last row needs to know that TalkBack is on. The runner tells the server in its reply to a TalkBack call, or the server notes `on` from its own route. Keep it in memory like other hints, with no database trip.
- When the TalkBack hint applies, it replaces `tap_by_element` for that call. One hint per reply.
- The normal hint rules apply: agent keys only, `X-Emuly-Hints: off` works, each hint at most once per caller per 10 minutes.
- The refused `emu event send` error message also names the route.
- Tests in `lib/agent-hints.test.ts`: each row above gives the hint; a normal `input tap` with TalkBack off still gives `tap_by_element`; the browser gets no hint.

## Phase 4: Skill and docs

- No new page. Add a short TalkBack section (about 10 lines) to an existing task page, probably `references/tasks/screenshots.md` next to the UI tree: the actions, one example, and "taps through adb do not move TalkBack focus".
- One line in `SKILL.md`'s task list that points to that section. Raise `AGENT_RUNBOOK_VERSION` in `lib/agent-runbook.ts`.
- Say that the voice is eSpeak NG (robotic, but the words are correct).

## Phase 5: Automated tests

- `phone/runner/talkback.test.mjs` (or the runner's test place): gesture event lists, scaling, timing, action checks, no agent text in console lines.
- `lib/phone/phone-agent-api.test.ts`: bad action → 400; phone not ready; old runner → `runner_update_required`; no spoken text in the activity row.
- `pnpm lint`, `pnpm test`, `pnpm build`.

## Phase 6: Local end-to-end test (localhost:4321)

Use a test account, not your main account. Write the results as a table in `docs/talkback-local-test.md`, like `docs/pr57-local-test.md`.

| Area | Case | Pass when |
|---|---|---|
| Setup | New phone boots | eSpeak NG installed and default; boot time not slower by more than 2 s |
| Setup | Wake an old phone | Runner updates; eSpeak NG installs once |
| Speech | `on`, then `next` | Phone speaks; `spoken` matches |
| Speech | Recording during `next` | Video has audio |
| Drive | `next` × 5, `previous` × 5 | Focus moves in order and back |
| Drive | `activate` on a button | Button acts |
| Drive | `scroll_forward` in Settings | List scrolls |
| Drive | `focus` with `@e` ref | Focus lands on that element |
| Drive | `read_all` on Settings | Full list, stops at repeat, under the cap |
| Drive | `back`, `home` | Works |
| Off | `off` | TalkBack off; normal taps work again |
| Errors | Bad action, missing x/y | 400 with a clear message |
| Errors | Phone stopped | `phone_not_ready` |
| Errors | Two calls at once | Second waits, both succeed |
| Errors | Emulator restarts mid-session | Next call opens the console again |
| Speed | 20 × `next` | Median and p95 written down; median under 500 ms |
| CLI | `emuly talkback <phone> next` | Same reply as the API |
| Skill | A fresh agent with only the skill | Finishes a "check the labels" task with no help |
| Security | Agent tries raw `emu event send` | Still refused, and the reply has the TalkBack hint |
| Hint | `settings put secure enabled_accessibility_services ...talkback` through `/adb` | Reply has `use_talkback_route` |
| Hint | `input tap` with TalkBack on | Reply has `use_talkback_route`, not `tap_by_element` |
| Hint | A fresh agent with no skill, asked to "test with TalkBack" | Finds the route from the hint alone |

## Phase 7: Release

1. Show you the diff. Wait for your yes.
2. Push to `main` (no migration is needed).
3. Move the UserJot post to completed and close #62.

## Later (TODO)

- **Natural voice option for demo videos:** Marmalade TTS (Kokoro) or SherpaTTS with one small voice. First measure its delay on a real Emuly phone, check for an x86_64 build, and check each voice's own license. eSpeak NG stays the default. Also noted in #62.
- Report why Google's engine fails (logcat) to the Android emulator tracker.

## Risks

| Risk | What we do |
|---|---|
| S2 fails (console touches ignored) | gRPC `sendTouch`, then the `uhid` touchscreen in the runner. Ask first |
| S5 fails (no spoken text) | Return the focused node only. Ask first |
| eSpeak NG APK lacks x86_64 | Build it from source in CI, or use RHVoice |
| A TalkBack update changes its gestures | Gestures in one table; a test run in Phase 6 finds it |
| Speech text holds private data | Never stored and never logged; only sent back to the caller |
