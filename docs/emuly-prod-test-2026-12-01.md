# Emuly production regression test — 1 December 2026

## Summary

- **B2 browser and agent Unicode in Android Settings**. Browser Ctrl+V did not produce the exact text. The agent input preserved it. [b2-browser-and-agent-unicode-in-android-settings.png](.verify/emuly-prod-2026-12-01/native-retry/b2-browser-and-agent-unicode-in-android-settings.png)
- **B2 browser paste handler alternative**. The complete ASCII and Unicode value did not reach Android. [b2-browser-paste-handler-alternative.png](.verify/emuly-prod-2026-12-01/visibility/b2-browser-paste-handler-alternative.png)
- **B3 visibility cycle 1 (2 s)**. The tab was hidden for 4.02 s on the planned 2 s attempt. It took 3.37 s after return to show the launcher, with no new socket or reconnect indicator. [hidden-1.png](.verify/emuly-prod-2026-12-01/visibility/hidden-1.png)
- **B6 recording track end alignment**. Reconnect MP4 video ended at 34.96 s and audio ended at 25.65 s, a 9.32 s difference. The mid-stream audio track was 1.75 s longer than video. The muted-browser tracks ended within 0.034 s. These are track timestamps. [track-timing.json](.verify/emuly-prod-2026-12-01/audio-retry/track-timing.json)

| Part | Checklist outcomes |
|---|---|
| A · Automated phone check | 15 PASS · 0 FAIL |
| B · Release | 21 PASS · 4 FAIL · 5 BLOCKED · 1 NOT RUN |
| C · Product sweep | 13 PASS · 0 FAIL · 2 BLOCKED · 3 NOT RUN |
| D · Edge cases | 7 PASS · 0 FAIL · 0 BLOCKED · 1 NOT RUN |

The three scheduled Stop/Wake cycles connected directly on the first socket in 159–940 ms with no false network notice. The core production automation, runner 47, scrcpy 5.0.1 and SwiftShader were verified on **phone-gentle-wombat** under GitHub **ditipriya02**. The failed checks limit release sign-off. A pre-release baseline was outside this run.

Target [emuly.xyz](https://emuly.xyz). Tested from checkout 662ae6ecc0e1764a5b420b5b392c6a896e87c3f7. Public health exposed no deployment SHA. Main CI passed. The prebuild was **completed** with conclusion **success** at the final check. [PR #55](https://github.com/codewarnab/emuly/pull/55) · [Main CI](https://github.com/codewarnab/emuly/actions/runs/46702002659) · [Codespaces prebuild](https://github.com/codewarnab/emuly/actions/runs/46702894793)

## A · Automated real-phone check

Runner wanted: 47. Passed 15 of 15.

| Result | Step | Started (IST) | Time | Detail |
|---|---|---|---|---|
| PASS | browser: signed in to the Emuly console | 1/12/2026, 23:08:35 | 1.8 s | signed in |
| PASS | phone: reuse or start, wait for Android ready | 1/12/2026, 23:08:36 | 99.1 s | phone-gentle-wombat (generic) |
| PASS | runner: /health version is 47 | 1/12/2026, 23:10:16 | 10.8 s | version 47, scripts ca27d027c325d1cc |
| PASS | screenshot: a PNG of the screen | 1/12/2026, 23:10:26 | 3.3 s | 234912 bytes |
| PASS | video: a 5 s recording has frames | 1/12/2026, 23:10:30 | 11.7 s | 46 frames, 7717 ms, first frame 3735 ms, 328600 bytes |
| PASS | browser: the phone page shows the running phone | 1/12/2026, 23:10:41 | 0.5 s | https://emuly.xyz/app/phones/phone-gentle-wombat |
| PASS | apps: 1 APK upload in 4 MiB chunks, succeeded | 1/12/2026, 23:10:42 | 46.9 s | org.fossify.math, 7047681 bytes |
| PASS | apps: 2 URL installs sent at once: one runs, one gets 409 operation_active; then both succeed | 1/12/2026, 23:11:29 | 18.2 s | 409 with fix; then de.markusfisch.android.binaryeye, org.fossify.notes |
| PASS | browser: Apps panel shows the installs | 1/12/2026, 23:11:47 | 1.6 s | App installed shown |
| PASS | apps: a URL that is not an APK fails | 1/12/2026, 23:11:49 | 1.7 s | invalid_apk Choose a valid, signed standalone APK. The file could not be verified. |
| PASS | apps: a large URL install is cancelled | 1/12/2026, 23:11:50 | 2.7 s | cancelled at 1801889 bytes |
| PASS | apps: the inventory lists the 3 installed apps | 1/12/2026, 23:11:53 | 0.2 s | all 3 listed |
| PASS | link: emuly link 38777 opens; the phone reaches this computer | 1/12/2026, 23:11:53 | 27.7 s | phone read the reply (exit 0); Links panel: Open |
| PASS | link: close, then the port is gone | 1/12/2026, 23:12:21 | 1.4 s | GET /links and the Links panel |
| PASS | phone: stop (the phone is kept, never deleted) | 1/12/2026, 23:12:22 | 46.3 s | stopped |

The pnpm wrapper rejected the detached worktree’s dependency junction. I ran the same Node entrypoint with Chromium sandboxing and a temporary Diti browser profile. [result.md](.verify/emuly-prod-2026-12-01/part-a/result.md) · [recording.mp4](.verify/emuly-prod-2026-12-01/part-a/recording.mp4)

The preliminary attempt was 12/15. The first agent key could see phone-crystal-bison under codewarnab, while Chrome was signed in as ditipriya02. That browser showed “This link leads nowhere” on the phone URL. The browser running-state, Apps panel and open-link checks failed. On the requested Diti account, all three passed. [result.md](.verify/emuly-prod-2026-12-01/initial-account/result.md) · [identity.json](.verify/emuly-prod-2026-12-01/part-a/identity.json)

The temporary test harness now reads GET /v1/me through the browser and the agent key, compares github_login, and checks that both paths can list the phone before Wake. This exposes the identity mismatch before an ambiguous 404 or a screenshot.

## B · Release checks

| Check | Expected | Actual | Result | Time IST | Evidence |
|---|---|---|---|---|---|
| B1 runner, scrcpy and renderer on the live phone | Runner 47, scrcpy 5.0.1 and SwiftShader with live video | {"runner":47,"scrcpy":"5.0.1","swiftshader":true,"video":"live"} | PASS | 01 Dec, 23:21:20 | [b1-runner-scrcpy-and-renderer-on-the-live-phone.png](.verify/emuly-prod-2026-12-01/browser-headless/b1-runner-scrcpy-and-renderer-on-the-live-phone.png) |
| B1 scheduler in-place upgrade | Upgrade the runner without re-booting Android | The test phone started in the stopped state. No pre-release running test phone was available. | BLOCKED | — | — |
| B1 viewer navigation, tap and swipe retry | Recents, Back, Home, tap, swipe and Escape control Android | Recents and Back changed the picture. Home returned to a frame distinct from Settings. Tap, swipe and Escape were sent without individual on-device confirmation. | BLOCKED | 01 Dec, 23:27:22 | [b1-viewer-navigation-tap-and-swipe-retry.png](.verify/emuly-prod-2026-12-01/release-retry/b1-viewer-navigation-tap-and-swipe-retry.png) |
| B1 phone sound and viewer speaker control | Android audio is captured and the viewer speaker can be enabled | The speaker control enabled successfully. A native preview produced a decoded audio peak of -5.7 dB. Live human listening was outside this check. | PASS | 01 Dec, 23:46:23 | [b1-verify-android-tone-preview-and-browser-speaker.png](.verify/emuly-prod-2026-12-01/audio-retry/b1-verify-android-tone-preview-and-browser-speaker.png) |
| B2 browser and agent Unicode in Android Settings | Browser Ctrl+V and agent input preserve ASCII, café, नमस्ते and 😀 | {"browserExact":false,"agentExact":true} | FAIL | 01 Dec, 23:32:48 | [b2-browser-and-agent-unicode-in-android-settings.png](.verify/emuly-prod-2026-12-01/native-retry/b2-browser-and-agent-unicode-in-android-settings.png) |
| B2 browser paste handler alternative | Browser paste event forwards exact text without using the system clipboard | The complete ASCII and Unicode value did not reach Android | FAIL | 01 Dec, 23:41:54 | [b2-browser-paste-handler-alternative.png](.verify/emuly-prod-2026-12-01/visibility/b2-browser-paste-handler-alternative.png) |
| B3 visibility cycle 1 (2 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":4024,"returnMs":3368,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null} | FAIL | 01 Dec, 23:36:40 | [hidden-1.png](.verify/emuly-prod-2026-12-01/visibility/hidden-1.png) |
| B3 visibility cycle 2 (10 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":10524,"returnMs":16,"target":"settings","newSockets":0,"reconnecting":false,"inputMs":1724} | PASS | 01 Dec, 23:36:57 | [hidden-2.png](.verify/emuly-prod-2026-12-01/visibility/hidden-2.png) |
| B3 visibility cycle 3 (45 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":45012,"returnMs":8,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null} | PASS | 01 Dec, 23:37:42 | [hidden-3.png](.verify/emuly-prod-2026-12-01/visibility/hidden-3.png) |
| B3 visibility cycle 4 (70 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":70014,"returnMs":1171,"target":"settings","newSockets":1,"reconnecting":true,"inputMs":1221} | PASS | 01 Dec, 23:38:58 | [hidden-4.png](.verify/emuly-prod-2026-12-01/visibility/hidden-4.png) |
| B3 visibility cycle 5 (2 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":2014,"returnMs":615,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null} | PASS | 01 Dec, 23:39:01 | [hidden-5.png](.verify/emuly-prod-2026-12-01/visibility/hidden-5.png) |
| B3 visibility cycle 6 (10 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":10028,"returnMs":19,"target":"settings","newSockets":0,"reconnecting":false,"inputMs":972} | PASS | 01 Dec, 23:39:13 | [hidden-6.png](.verify/emuly-prod-2026-12-01/visibility/hidden-6.png) |
| B3 visibility cycle 7 (45 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":45024,"returnMs":21,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null} | PASS | 01 Dec, 23:39:58 | [hidden-7.png](.verify/emuly-prod-2026-12-01/visibility/hidden-7.png) |
| B3 visibility cycle 8 (70 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":70030,"returnMs":628,"target":"settings","newSockets":1,"reconnecting":true,"inputMs":1046} | PASS | 01 Dec, 23:41:13 | [hidden-8.png](.verify/emuly-prod-2026-12-01/visibility/hidden-8.png) |
| B3 visibility cycle 9 (2 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":2022,"returnMs":11,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null} | PASS | 01 Dec, 23:41:16 | [hidden-9.png](.verify/emuly-prod-2026-12-01/visibility/hidden-9.png) |
| B3 visibility cycle 10 (10 s) | Chrome confirms a native hide. Current frame returns within about 1 s for short hides. Reconnect is allowed after 60 s. | {"hiddenMs":10028,"returnMs":16,"target":"settings","newSockets":0,"reconnecting":false,"inputMs":845} | PASS | 01 Dec, 23:41:28 | [hidden-10.png](.verify/emuly-prod-2026-12-01/visibility/hidden-10.png) |
| B3 hidden before first frame | Hide a new viewer before frames. On return show the current Android screen. | {"returnMs":35,"route":null} | PASS | 01 Dec, 23:41:32 | [hidden-first-view.png](.verify/emuly-prod-2026-12-01/visibility/hidden-first-view.png) |
| B4 Wake 1 and first socket | First direct handshake under 3 s without a false network notice | Direct HTTP 101 in 359 ms. One /direct-result returned 204. | PASS | 01 Dec, 23:14:51 | [b4-wake-1-and-first-socket.png](.verify/emuly-prod-2026-12-01/browser/b4-wake-1-and-first-socket.png) |
| B4 Wake 2 and first socket | First direct handshake under 3 s without a false network notice | Direct HTTP 101 in 159 ms. Zero /direct-result calls in the fresh viewer. | PASS | 01 Dec, 23:17:13 | [b4-wake-2-and-first-socket.png](.verify/emuly-prod-2026-12-01/browser/b4-wake-2-and-first-socket.png) |
| B4 Wake 3 and first socket | First direct handshake under 3 s without a false network notice | Direct HTTP 101 in 940 ms. Zero /direct-result calls in the fresh viewer. | PASS | 01 Dec, 23:19:26 | [b4-wake-3-and-first-socket.png](.verify/emuly-prod-2026-12-01/browser/b4-wake-3-and-first-socket.png) |
| B5 two tabs and closed tab | Both tabs display changing frames, and the first continues after the other closes | Both tabs showed changing frames. The original kept changing after the other closed | PASS | 01 Dec, 23:21:12 | [b5-two-tabs-and-closed-tab.png](.verify/emuly-prod-2026-12-01/browser-headless/b5-two-tabs-and-closed-tab.png) |
| B5 existing tab resumes after Wake 2 | An open viewer resumes after Stop/Wake without a false network notice | direct handshake in 667 ms | PASS | 01 Dec, 23:17:13 | [b5-existing-tab-resumes-after-wake-2.png](.verify/emuly-prod-2026-12-01/browser/b5-existing-tab-resumes-after-wake-2.png) |
| B5 existing tab resumes after Wake 3 | An open viewer resumes after Stop/Wake without a false network notice | direct handshake in 758 ms | PASS | 01 Dec, 23:19:26 | [b5-existing-tab-resumes-after-wake-3.png](.verify/emuly-prod-2026-12-01/browser/b5-existing-tab-resumes-after-wake-3.png) |
| B6 mid-stream 20-second recording with verified native preview | After 30 s of playback, record 20 s with playable H.264 and non-silent Opus | {"file":"recording-midstream.mp4","durationSeconds":22.954958,"tone":"Your New Adventure","video":"h264","audio":"opus","peakDb":0,"browserPlayed":true} | PASS | 01 Dec, 23:46:48 | [b6-mid-stream-20-second-recording-with-verified-native-preview.png](.verify/emuly-prod-2026-12-01/audio-retry/b6-mid-stream-20-second-recording-with-verified-native-preview.png) |
| B6 recording across reconnect with verified native preview | The recording remains playable across a reconnect | {"file":"recording-reconnect.mp4","durationSeconds":34.964789,"tone":"The Big Adventure","video":"h264","audio":"opus","peakDb":-1.5,"browserPlayed":true} | PASS | 01 Dec, 23:47:15 | [b6-recording-across-reconnect-with-verified-native-preview.png](.verify/emuly-prod-2026-12-01/audio-retry/b6-recording-across-reconnect-with-verified-native-preview.png) |
| B6 recording with browser speaker off and verified native preview | The recording has phone audio with the browser speaker off | {"file":"recording-muted-browser.mp4","durationSeconds":13.144822,"tone":"Your New Adventure","video":"h264","audio":"opus","peakDb":-1.5,"browserPlayed":true} | PASS | 01 Dec, 23:47:30 | [b6-recording-with-browser-speaker-off-and-verified-native-preview.png](.verify/emuly-prod-2026-12-01/audio-retry/b6-recording-with-browser-speaker-off-and-verified-native-preview.png) |
| B6 recording track end alignment | Video and audio timelines end together within normal encoding tolerance | Reconnect MP4 video ended at 34.96 s and audio ended at 25.65 s, a 9.32 s difference. The mid-stream audio track was 1.75 s longer than video. The muted-browser tracks ended within 0.034 s. These are track timestamps. | FAIL | 01 Dec, 23:47:15 | [track-timing.json](.verify/emuly-prod-2026-12-01/audio-retry/track-timing.json) |
| B6 audible playback and A/V sync | Listen and confirm sound lines up with video | Chrome played the clips and FFmpeg decoded non-silent audio. No synchronized audio/video cue or human listening check was used. | NOT RUN | — | — |
| B7 launcher, Settings, Chrome and animated patterns | Launcher, Settings, Chrome, animation and independent Android capture look right | Launcher and Settings rendered. Android Chrome did not reach the synthetic fixture before the deadline. An independent Android screenshot showed the first-run Chrome setup on the later control attempt, blocking Chrome animation coverage. | BLOCKED | 01 Dec, 23:29:39 | [b7-launcher-settings-chrome-and-animated-patterns.png](.verify/emuly-prod-2026-12-01/release-retry/b7-launcher-settings-chrome-and-animated-patterns.png) |
| B7 Android Chrome control on ordinary public page | Ordinary HTTPS page loads in Android Chrome independently of the local fixture | Android remained on the Make Chrome your own first-run setup during the control attempt. The screenshot confirms that setup, and page rendering could not be evaluated. | BLOCKED | 01 Dec, 23:33:33 | [agent-android-chrome-control.png](.verify/emuly-prod-2026-12-01/native-retry/agent-android-chrome-control.png) |
| B review changes | 120 s distributed state, recheck limit, one port reopen per tab and error logging | The external run captured browser responses. It could not independently observe distributed leases or prove server-side logging for the negative paths. | BLOCKED | — | — |

## C · Product sweep

| Check | Expected | Actual | Result | Time IST | Evidence |
|---|---|---|---|---|---|
| C1 signed-out dashboard redirects | Diti account and correct access on sign-in/out | An isolated signed-out Chrome context saw Sign in | PASS | 01 Dec, 23:14:07 | [signin.json](.verify/emuly-prod-2026-12-01/part-a/signin.json) |
| C1 GitHub sign-in | Diti account and correct access on sign-in/out | Emuly dashboard identified the fresh session as ditipriya02 | PASS | 01 Dec, 23:14:10 | [signin.json](.verify/emuly-prod-2026-12-01/part-a/signin.json) |
| C1 GitHub sign-out | Diti account and correct access on sign-in/out | After logout, /v1/me returned 401 | PASS | 01 Dec, 23:14:12 | [signin.json](.verify/emuly-prod-2026-12-01/part-a/signin.json) |
| C1 signed-in dashboard and plan | Dashboard lists the target in the stopped state with plan or hours | Test phone listed, with the stopped state and plan or hours visible | PASS | 01 Dec, 23:13:21 | [c1-signed-in-dashboard-and-plan.png](.verify/emuly-prod-2026-12-01/browser/c1-signed-in-dashboard-and-plan.png) |
| C1 booting and running labels | Show boot progress and the running phone | Running state passed in A. The exact booting UI label was not asserted. | BLOCKED | — | — |
| C2 create flow | Create only if reuse is unavailable | Reused an existing phone. | NOT RUN | — | — |
| C3 plan, Start and Stop | Show usage and verify transitions | Usage or plan text appeared. Three initial Wakes and three corresponding Stops were verified. | PASS | 01 Dec, 23:14:51 | [c1-signed-in-dashboard-and-plan.png](.verify/emuly-prod-2026-12-01/browser/c1-signed-in-dashboard-and-plan.png) |
| C3 Keep and idle warning | Verify if offered | A 30 min idle policy was displayed. Keep and an active idle warning were not observed. | NOT RUN | — | — |
| C4 phone panels and one new activity row | Screen, Apps, Links and one activity row per agent action | Apps, Links and Log were visited; the newly sent agent note appeared once | PASS | 01 Dec, 23:23:13 | [c4-phone-panels-and-one-new-activity-row.png](.verify/emuly-prod-2026-12-01/browser-headless/c4-phone-panels-and-one-new-activity-row.png) |
| C4 app installs and links | APK upload, URL installs, concurrent handling, cancel, open/read/close port | All passed in A. One concurrent URL install returned 409 with guidance, then both APKs installed. | PASS | 01 Dec, 23:10:42 | [result.md](.verify/emuly-prod-2026-12-01/part-a/result.md) |
| C5 browser screenshot download | Browser downloads a PNG | PNG download saved as browser-screenshot.png | PASS | 01 Dec, 23:21:54 | [c5-browser-screenshot-download.png](.verify/emuly-prod-2026-12-01/browser-headless/c5-browser-screenshot-download.png) |
| C5 CLI screenshot | Capture through the CLI | The installed Emuly CLI has no screenshot subcommand. The API screenshot and browser download succeeded. The optional agent-device executable was unavailable. | BLOCKED | — | — |
| C6 agent API identity, list, status, screenshot and ADB | Correct account, phone list, status, PNG and ADB | {"account":"ditipriya02","android":"16","pngBytes":147443} | PASS | 01 Dec, 23:21:54 | [c6-agent-api-identity-list-status-screenshot-and-adb.png](.verify/emuly-prod-2026-12-01/browser-headless/c6-agent-api-identity-list-status-screenshot-and-adb.png) |
| C6 missing key and unknown phone status | 401 without a key and 404 for unknown phone | {"missing":401,"unknown":404} | PASS | 01 Dec, 23:21:54 | — |
| C7 webhook delivery | Test delivery if configured | Zero webhooks were configured. | NOT RUN | 01 Dec, 23:21:54 | — |
| C8 375 × 812 phone layout | Phone page fits 375 × 812 without horizontal overflow | {"width":375,"documentWidth":375} | PASS | 01 Dec, 23:23:04 | [mobile-375x812.png](.verify/emuly-prod-2026-12-01/browser-headless/mobile-375x812.png) |
| C9 browser console | No unexplained browser console errors | 11 distinct expected abort and offline messages. See the sanitized excerpt. | PASS | 01 Dec, 23:23:13 | [console.json](.verify/emuly-prod-2026-12-01/browser-headless/console.json) |
| C10 production health and slow waits | HTTP 200 at checkpoints and record slow waits | Health returned 200 at sampled checkpoints and the final scheduler sample reported late=false. Boot and reconnect measurements appear below. | PASS | 01 Dec, 23:48:06 | [final-environment.json](.verify/emuly-prod-2026-12-01/browser/final-environment.json) |

## D · Edge cases

| Check | Expected | Actual | Result | Time IST | Evidence |
|---|---|---|---|---|---|
| D Fast 4G retry | Viewer displays changing Android frames under Fast 4G | Distinct Android launcher and Settings frames arrived within the retry budget | PASS | 01 Dec, 23:27:32 | [d-fast-4g-retry.png](.verify/emuly-prod-2026-12-01/release-retry/d-fast-4g-retry.png) |
| D throttled Slow 4G | Viewer displays changing Android frames under Slow 4G | The viewer produced different Android frames under CDP throttling | PASS | 01 Dec, 23:22:55 | [d-throttled-slow-4g.png](.verify/emuly-prod-2026-12-01/browser-headless/d-throttled-slow-4g.png) |
| D network down 10 seconds and recovery | Viewer reconnects on its own after a 10 s outage | One reconnect opened. Changing frames were confirmed 10.69 s after restoring connectivity. | PASS | 01 Dec, 23:22:15 | [d-network-down-10-seconds-and-recovery.png](.verify/emuly-prod-2026-12-01/browser-headless/d-network-down-10-seconds-and-recovery.png) |
| D five quick page refreshes | The fifth reload reaches a changing stream | Five successive reloads completed; the final viewer displayed changing frames | PASS | 01 Dec, 23:23:02 | [d-five-quick-page-refreshes.png](.verify/emuly-prod-2026-12-01/browser-headless/d-five-quick-page-refreshes.png) |
| D two simultaneous phones and isolated input | Two streams with input routed only to the intended phone | The second Diti phone was already running outside the test. I left its lifecycle and input alone. | NOT RUN | — | — |
| D stopped phone page after cycle 1 | An open phone page shows its stopped state | The open tab displayed the stopped state | PASS | 01 Dec, 23:15:47 | [d-stopped-phone-page-after-cycle-1.png](.verify/emuly-prod-2026-12-01/browser/d-stopped-phone-page-after-cycle-1.png) |
| D stopped phone page after cycle 2 | An open phone page shows its stopped state | The open tab displayed the stopped state | PASS | 01 Dec, 23:17:54 | [d-stopped-phone-page-after-cycle-2.png](.verify/emuly-prod-2026-12-01/browser/d-stopped-phone-page-after-cycle-2.png) |
| Stop with phone page open and verify stopped | An open phone page shows the final stopped state | Phone stopped and the open tab showed the stopped state | PASS | 01 Dec, 23:24:01 | [stop-with-phone-page-open-and-verify-stopped.png](.verify/emuly-prod-2026-12-01/browser-headless/stop-with-phone-page-open-and-verify-stopped.png) |

## Failed attempts and reproduction

- **B5 two tabs and closed tab** at 01 Dec, 23:15:03 IST (11.35 s). Settings and launcher never produced distinct browser frames. Open the same running phone in two viewers. Close one, switch between Settings and launcher, and check frame changes. [b5-two-tabs-and-closed-tab.png](.verify/emuly-prod-2026-12-01/browser/b5-two-tabs-and-closed-tab.png)
- **B1 browser taps, swipe, keys and Android navigation** at 01 Dec, 23:21:21 IST (0.69 s). Recents did not change the live image. Open Settings, click Recent apps in the viewer, compare against the previous Android frame, then check Back and Home. The first attempt sampled at 600 ms. [b1-browser-taps-swipe-keys-and-android-navigation.png](.verify/emuly-prod-2026-12-01/browser-headless/b1-browser-taps-swipe-keys-and-android-navigation.png)
- **B7 launcher, Settings, Chrome and animated patterns** at 01 Dec, 23:21:50 IST (28.57 s). Android Chrome did not show the local test page. Open the temporary local test link in Android Chrome and wait for its text field and tone button. Capture both the viewer and an independent agent screenshot. [b7-launcher-settings-chrome-and-animated-patterns.png](.verify/emuly-prod-2026-12-01/browser-headless/b7-launcher-settings-chrome-and-animated-patterns.png)
- **D throttled Fast 4G** at 01 Dec, 23:22:47 IST (31.36 s). Settings and launcher never produced distinct browser frames (Android foreground ). Set CDP to Fast 4G with 60 ms latency, 500,000 byte/s down and 375,000 byte/s up. Reload the viewer and switch between launcher and Settings. [d-throttled-fast-4g.png](.verify/emuly-prod-2026-12-01/browser-headless/d-throttled-fast-4g.png)
- **B7 launcher, Settings, Chrome and animated patterns** at 01 Dec, 23:29:39 IST (127.10 s). Android Chrome fixture did not load; see chrome-fixture-diagnostics.json. Open the temporary local test link in Android Chrome and wait for its text field and tone button. Capture both the viewer and an independent agent screenshot. [b7-launcher-settings-chrome-and-animated-patterns.png](.verify/emuly-prod-2026-12-01/release-retry/b7-launcher-settings-chrome-and-animated-patterns.png)
- **B2 browser and agent Unicode in Android Settings** at 01 Dec, 23:32:48 IST (50.27 s). {"browserExact":false,"agentExact":true}. Focus the Android text field, paste via Ctrl+V, then send the test text through the agent. Compare exact Unicode against the Android UI tree. [b2-browser-and-agent-unicode-in-android-settings.png](.verify/emuly-prod-2026-12-01/native-retry/b2-browser-and-agent-unicode-in-android-settings.png)
- **B1 phone audio from Android ringtone preview** at 01 Dec, 23:32:57 IST (8.85 s). Ringtone preview list had no selectable sound. Open Settings, click Recent apps in the viewer, compare against the previous Android frame, then check Back and Home. The first attempt sampled at 600 ms. [b1-phone-audio-from-android-ringtone-preview.png](.verify/emuly-prod-2026-12-01/native-retry/b1-phone-audio-from-android-ringtone-preview.png)
- **B7 Android Chrome control on ordinary public page** at 01 Dec, 23:33:33 IST (35.84 s). Android Chrome did not display Example Domain either. Open the temporary local test link in Android Chrome and wait for its text field and tone button. Capture both the viewer and an independent agent screenshot. Independent Android capture showed the first-run onboarding. [agent-android-chrome-control.png](.verify/emuly-prod-2026-12-01/native-retry/agent-android-chrome-control.png) [b7-android-chrome-control-on-ordinary-public-page.png](.verify/emuly-prod-2026-12-01/native-retry/b7-android-chrome-control-on-ordinary-public-page.png)
- **B3 visibility cycle 1 (2 s)** at 01 Dec, 23:36:40 IST (7.56 s). {"hiddenMs":4024,"returnMs":3368,"target":"home","newSockets":0,"reconnecting":false,"inputMs":null}. Switch to another tab in isolated Chrome, confirm document.hidden, change Android screen through the agent, then compare the viewer when brought back on the isolated desktop. [hidden-1.png](.verify/emuly-prod-2026-12-01/visibility/hidden-1.png)
- **B2 browser paste handler alternative** at 01 Dec, 23:41:54 IST (22.13 s). The complete ASCII and Unicode value did not reach Android. Focus the Android text field, paste via Ctrl+V, then send the test text through the agent. Compare exact Unicode against the Android UI tree. [b2-browser-paste-handler-alternative.png](.verify/emuly-prod-2026-12-01/visibility/b2-browser-paste-handler-alternative.png)
- **B6 mid-stream 20-second ringtone recording** at 01 Dec, 23:42:28 IST (23.19 s). Captured Opus did not include audible-level signal: {"file":"recording-midstream.mp4","durationSeconds":22.256521,"video":"h264","audio":"opus","peakDb":-91}. Play the Android test tone, wait 30 s, record from the browser, download and decode. Repeat across an outage and with the viewer speaker off. The first sound selection hit the picker heading, so the silent clip did not establish a recording regression. [b6-mid-stream-20-second-ringtone-recording.png](.verify/emuly-prod-2026-12-01/visibility/b6-mid-stream-20-second-ringtone-recording.png)
- **B6 recording reconnect with ringtone** at 01 Dec, 23:42:53 IST (25.18 s). Viewer did not reconnect for recording setup. Play the Android test tone, wait 30 s, record from the browser, download and decode. Repeat across an outage and with the viewer speaker off. The isolated DevTools socket setup did not complete, so this did not test a recording across a network break. [b6-recording-reconnect-with-ringtone.png](.verify/emuly-prod-2026-12-01/visibility/b6-recording-reconnect-with-ringtone.png)

All browser observations in this section used phone-gentle-wombat on runner 47. The first headed harness could not establish true Chrome visibility and interrupted the desktop. The isolated browser used native Chrome tab visibility on a separate Windows desktop. Its switch did not activate any window on the main desktop. The sanitized console excerpt records routes and error names. [console.json](.verify/emuly-prod-2026-12-01/browser-headless/console.json)

Reproduce the recording timing mismatch by starting a browser recording, selecting The Big Adventure in the Android Pixel Sounds preview, breaking the network for 5 s, recovering the stream, previewing the next tone and saving. Run ffprobe -show_entries stream=codec_type,start_time,duration on the downloaded file. The sample starts both tracks at 0, with 34.964789 s video and 25.648000 s audio. [recording-reconnect.mp4](.verify/emuly-prod-2026-12-01/audio-retry/recording-reconnect.mp4) · [track-timing.json](.verify/emuly-prod-2026-12-01/audio-retry/track-timing.json)

## Measurements

| Cycle | Android ready (s) | Wake to live canvas (s) | Route | Handshake (ms) | First binary packet after socket (s) |
|---|---:|---:|---|---:|---:|
| 1 | 83.73 | 89.87 | direct | 359 | 4.62 |
| 2 | 80.51 | 85.54 | direct | 159 | 2.83 |
| 3 | 78.58 | 91.68 | direct | 940 | 9.98 |
| release retry | 79.59 | 87.74 | direct | 753 | 5.95 |
| native retry | 81.05 | 87.47 | direct | 707 | 3.94 |
| visibility | 86.95 | — | — | — | — |
| audio retry | 96.90 | 106.30 | direct | 320 | 6.50 |

Native visibility: 9/10 cycles met the checks. The per-cycle table includes actual hidden durations, return timing, new socket count and viewer input timing when tested. For short attempts, Android action latency sometimes stretched the planned 2 s hide. [network.json](.verify/emuly-prod-2026-12-01/visibility/network.json)

Part A reached Android ready about 84 s after Wake. The runner capture returned 46 frames over 7.717 s, with its first capture frame at 3.735 s. The browser measurements use the first observed live canvas. Socket handshakes and first binary packets are measured separately. The isolated visibility run did not record a first-paint or first-socket timing for its initial Wake. One fresh Wake viewer posted /direct-result and received HTTP 204. Two further 204 responses appeared in the headless edge sweep. The responses did not classify the outcome.

Successful browser recordings: [recording-muted-browser.mp4](.verify/emuly-prod-2026-12-01/visibility/recording-muted-browser.mp4) · [recording-midstream.mp4](.verify/emuly-prod-2026-12-01/audio-retry/recording-midstream.mp4) · [recording-reconnect.mp4](.verify/emuly-prod-2026-12-01/audio-retry/recording-reconnect.mp4) · [recording-muted-browser.mp4](.verify/emuly-prod-2026-12-01/audio-retry/recording-muted-browser.mp4)

## Phone time and cleanup

- phone-gentle-wombat used approximately **36.9 phone-minutes**, including 4.53 minutes in Part A. The browser windows run from accepted Wake to verified stopped and include boot and shutdown confirmation.
- Browser cycle 1 at 01 Dec, 23:13:24–01 Dec, 23:15:46 IST, 2.37 minutes.
- Browser cycle 2 at 01 Dec, 23:15:51–01 Dec, 23:17:53 IST, 2.03 minutes.
- Browser cycle 3 at 01 Dec, 23:17:57–01 Dec, 23:24:00 IST, 6.04 minutes.
- Browser cycle release retry at 01 Dec, 23:25:37–01 Dec, 23:30:26 IST, 4.82 minutes.
- Browser cycle native retry at 01 Dec, 23:30:34–01 Dec, 23:34:20 IST, 3.77 minutes.
- Browser cycle visibility at 01 Dec, 23:34:51–01 Dec, 23:43:59 IST, 9.12 minutes.
- Browser cycle audio retry at 01 Dec, 23:44:06–01 Dec, 23:48:19 IST, 4.22 minutes.
- The preliminary phone-crystal-bison run used approximately **6 minutes** and was confirmed stopped. Combined estimated use was **42.9 phone-minutes**.
- phone-olive-tern was already running and was left alone. No phone was created or deleted.
- The temporary Diti key was revoked and verified with HTTP 401. The local credential file was removed. [cleanup.json](.verify/emuly-prod-2026-12-01/browser/cleanup.json)
