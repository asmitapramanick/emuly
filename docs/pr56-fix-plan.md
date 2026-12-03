# PR 56 fixes: root cause analysis and plan

Date: 3 Dec 2026. Source: `docs/pr56-production-test.md` (6 bugs). Base: main 77d9fa8.
Each claim below was checked in the code on 3 Dec 2026. Design rules come from the design-principles skill.

## Common causes

Three patterns cause 5 of the 6 bugs:

- **Two sources of truth for one fact** (bugs 1, 2, 6). The code asks the same question in two places, with two methods. One method was tested, the other was not.
- **Parsers that accept only the happy-path format** (bugs 2, 3). A reader assumes one encoding (JSON, double quotes) and fails silently on the other. No error, no log.
- **Fixtures written by hand, not captured from the real system** (bugs 1, 3, 5). Tests used the shape we expected, not the shape Android or the browser sends.

## Root cause analysis

### Bug 1: apps/open says `no_launcher` (new in PR 56)

- **Line:** `phone/runner/apps.mjs:356-359`.
- **Root cause:** The runner has two answers to "what is this app's launcher activity?". `inventory` (line 100) uses `query-activities --components`, which lists all launcher activities. `open` uses `resolve-activity`, which asks Android to *choose one*. When an app has 2 or more launcher activities, Android cannot choose, so it returns the chooser `android/com.android.internal.app.ResolverActivity`. So `/apps` shows the app as a launcher app, and `apps/open` then says it has no launcher. This is knowledge duplication (DRY).
- **Why tests missed it:** No unit test runs `open` with a fake adb. The PR test opened only apps with one launcher activity.
- **Same pattern elsewhere:** Only these two calls ask for launchers. `resolve-activity` is not used anywhere else.

### Bug 2: multipart `install` gets no `use_app_installs` hint (new in PR 56)

- **Line:** `lib/agent-hints.ts:186-189` (`readAdbBody`), rule at line 135.
- **Root cause:** The hints module parses the request body a second time, by itself. The adb route (`lib/phone/phone-agent-api.ts:467-479`) already parses JSON *and* multipart into `argsValue`. The hints copy knows only JSON. A multipart body gives `undefined`, `args` is `[]`, and the rule fails with no sign. This is a second parser of one request (DRY) and a silent fallback (not "crash loud").
- **Why tests missed it:** The hint tests build JSON requests only. The one rule that needs multipart (`install` sends a file) had no multipart test.
- **Same pattern elsewhere:** `readAdbMultipart` and `readJson` in `phone-agent-api.ts` are the real parsers. No other module re-parses the adb body.

### Bug 3: `/ui` drops text that has a double quote (older code)

- **Line:** `phone/runner/ui-tree.mjs:30`.
- **Root cause:** The XML attribute reader is a regex for `name="value"` only. XML also allows `name='value'`. Android's serializer writes single quotes when the value has a `"`. The regex skips that attribute and gives no error, so the node has no `text`. The reader is a partial XML parser with no contract.
- **Why tests missed it:** `lib/phone/ui-tree.test.ts` uses a hand-written XML string with double quotes only. No fixture was captured from a real dump with a `"` in text.
- **Same pattern elsewhere:** This is the only XML reader in `phone/` and `lib/`. The `<?xml version='1.0'` line uses single quotes too, but nothing reads it.

### Bug 4: boot stage goes backward (older code, 29 Nov)

- **Line:** `lib/phone/phone-stage.ts:36`.
- **Root cause:** `state_detail` carries two meanings in one column. It holds free text for people, and `phoneStage` also reads "has any detail" as "Android setup started". The start path writes `START_PENDING_DETAIL` (`phone-mutations.ts:571`) before GitHub starts the codespace. So the stage reads `android_setup`, then `phone-lifecycle.ts:89` clears or changes the detail and the stage goes back to `codespace_starting`. A display string is used as a state flag.
- **Why tests missed it:** `phone-stage.test.ts` checks each stage alone. No test runs the real sequence of rows that a start writes.
- **Same pattern elsewhere:** `phone-lifecycle.ts:79` compares `state_detail === START_PENDING_DETAIL` to decide a transition. That is the same text-as-flag pattern, but it is correct today.

### Bug 5: browser text without key events is lost (older code)

- **Line:** `components/phone/phone-screen.tsx:312-326`.
- **Root cause:** The phone screen takes text only from `keydown` (one printable `event.key`), `paste` and `compositionend`. Many inputs send no usable `keydown`: Android and iOS soft keyboards send `key: "Unidentified"` (229), and dictation, autofill and automation send only `beforeinput`/`input` with `insertText`. The handler is built on the key event, not on the text event that the browser defines for text.
- **Why tests missed it:** `pnpm verify:ui` types with Playwright `keyboard.type`, which sends `keydown` for each character. No test runs on a phone browser.
- **Same pattern elsewhere:** None. Other text fields in the app are normal `<input>` elements.

### Bug 6: the PNG preview makes a relay ticket on each page open (speed)

- **Line:** `components/phone/png-connection.ts:10`; server default at `lib/phone/phone-stream-api.ts:56`.
- **Root cause:** PR 56 changed the server default to "make a relay ticket unless `relay=0`". Three callers in `phone-video-connection.ts` (lines 222, 251, 527) were updated. The fourth caller, `png-connection.ts`, was not. The default is "costly" (opt-out), so each caller that is not changed pays two Turso writes. The URL is also built by hand in 4 places.
- **Why tests missed it:** `phone-stream-api.test.ts` tests the server with each query. No test checks what each client sends, and the page test only checks that video plays.
- **Same pattern elsewhere:** The 4 hand-built `stream-ticket` URLs.

## Fix plan

Order: small, safe, server-only fixes first. Runner fixes go together, with one `RUNNER_VERSION` raise (56 → 57). Client fixes last, because they need a check in the browser.

| Order | Bug | Where | Version raise | Deploy |
|---|---|---|---|---|
| 1 | 4 | `lib/phone/phone-stage.ts` | none | Vercel |
| 2 | 2 | `lib/agent-hints.ts`, `phone-agent-api.ts` | none | Vercel |
| 3 | 1 | `phone/runner/apps.mjs` | RUNNER_VERSION 57 (shared with 3) | Vercel + OCI scheduler |
| 4 | 3 | `phone/runner/ui-tree.mjs` | RUNNER_VERSION 57 | Vercel + OCI scheduler |
| 5 | 6 | `components/phone/png-connection.ts`, ticket URL helper | none | Vercel |
| 6 | 5 | `components/phone/phone-screen.tsx` | none | Vercel |

No change touches `content/skills/**` or `AGENT_RUNBOOK_VERSION`.

### Fix 4 (boot stage)

- **Choice:** In `phoneStage`, treat `START_PENDING_DETAIL` as `codespace_starting`: `phone.state_detail && phone.state_detail !== START_PENDING_DETAIL ? "android_setup" : "codespace_starting"`. Import the constant from `phone-lifecycle.ts`, so the text has one owner.
- **Rejected:** A new `starting_at` column (migration and deploy order for a one-line fix). Not writing the detail on start (`phone-lifecycle.ts:79` needs it to detect a start that GitHub has not shown yet).
- **Tests:** In `phone-stage.test.ts`, run the real row sequence of a start (stopped → booting + pending detail → booting + no detail → booting + setup detail → running) and assert the stage never goes backward.

### Fix 2 (multipart hint)

- **Choice:** Let the route give its parsed args to the hints. `finish(response, { args })` takes the args from the adb route after it parses them. `readAdbBody` stays only as a fallback for callers that pass nothing. One parser per request.
- **Rejected:** `request.clone().formData()` in the hints module. It parses up to 4 MB a second time on each install, and it keeps two parsers.
- **Tests:** In the hints test, a multipart `install @file0` gets `use_app_installs`. A JSON `install` still gets it.

### Fix 1 (apps/open launcher)

- **Choice:** One helper `launcherComponents(packageId?)` that runs `query-activities --components` and returns the `package/activity` lines. `inventory` and `open` both use it. `open` takes the first component of the package. Android lists the main launcher first, so this matches the launcher icon. Keep `resolve-activity` out.
- **Rejected:** Keep `resolve-activity` and fall back to `query-activities` on `ResolverActivity` (two paths, two fixtures). `monkey -p <pkg> -c LAUNCHER 1` (no `-W` wait, and a random event).
- **Tests:** A new runner test with a fake `adb`: one launcher, two launchers (the Google app output), no launcher (409), output from another package. Add the real `query-activities` output of the Google app as a fixture.
- **Check on a phone:** `apps/open com.google.android.googlequicksearchbox` returns `ok:true`. Run all 26 apps again.

### Fix 3 (/ui quotes)

- **Choice:** Regex `/([\w-]+)=(?:"([^"]*)"|'([^']*)')/g`, value `decode(dq ?? sq)`. This covers the full XML attribute grammar that `uiautomator` writes. Small and local.
- **Rejected:** An XML parser library in the runner (new dependency in each codespace for one regex).
- **Tests:** In `ui-tree.test.ts`, add a fixture captured from a real dump: `text='a"b c'`, plus `&apos;` and `&quot;` in both quote styles.
- **Check on a phone:** type `a"b c`, then `/ui` shows that text.

### Fix 6 (PNG preview ticket)

- **Constraint:** The PNG preview cannot use a direct ticket. Its frames WebSocket (`/app/phones/<id>/frames`) goes through Vercel and needs the relay `ticket`. With `relay=0` and a working direct path, the server sends no `ticket`, so only adding `relay=0` breaks the preview socket.
- **Choice:** While the video connects, the preview gets its first frame from `GET /app/phones/<id>/screen.png` (one HTTP call, no ticket). `png-connection.ts` opens its relay socket only after the video reports that direct failed. One helper `streamTicketUrl(id, { relay, quality })` for all 4 callers; `relay` is required.
- **Rejected:** Only add `relay=0` (breaks the preview socket). Wait with no preview until the video starts (blank screen for some seconds). Change the server default to `relay=0` (old cached pages lose the fallback). Let the PNG preview use the direct port (runner change).
- **Measure first:** time to first image on page open, before and after. If `screen.png` is clearly slower, keep the current code.
- **Tests:** A unit test for `streamTicketUrl`. In `verify:ui`, count `stream-ticket` requests without `relay=0` on a page open with direct working: expect 0.
- **Measure:** Turso writes per page open, before and after (expect 2 → 0).

### Fix 5 (browser text)

- **Choice:** Add `onBeforeInput`. For `inputType` `insertText` or `insertReplacementText` with `event.data`, call `preventDefault` and send the text as `paste` (same path as paste, max 2000). Skip it when `keydown` already sent the same character (keep a one-event flag), and skip it during composition (`compositionend` handles that).
- **Rejected:** Read the hidden input's value on `input` and diff it (state and edge cases). Remove the `keydown` text path (keys like Enter and arrows still need it).
- **Tests:** In `verify:ui`, dispatch `beforeinput` with `insertText` and no keydown, then check `/ui`. Check that a normal key press sends the text once, not twice.
- **Check on a phone:** On Android Chrome, type with the soft keyboard.

## After the fixes

1. `pnpm lint`, `pnpm test`, `pnpm build`.
2. Local test on localhost:4321 with test account ditipriya02 for fixes 1, 3, 5, 6.
3. Show the diff. Push only after a yes.
4. After the push: redeploy the OCI scheduler (runner 57).
