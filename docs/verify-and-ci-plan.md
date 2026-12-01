# Plan: honest CI and verification tools for agents (issue #34)

Date: 29 Nov 2026. Status: plan. Nothing in this file is built yet.

The issue was written on 16 Nov 2026. Much of it is already done (`docs/fast-checks-plan.md`).
This plan starts from the code as it is now. Section 1 shows what exists. Sections 2 to 8 are the
work that is left, in order. Each part is one small PR with before and after numbers.

## Rules (from the issue, unchanged)

- Never make a check faster by hiding failures. No retries, no wider timeouts, no skipped tests.
- Before you replace a tool, run the old tool and the new tool side by side. List what the new tool misses.
- One small PR for each part. Give before and after numbers from real runs.

## 1. What exists now (checked in the code, 29 Nov 2026)

| Issue part | State now | Evidence |
|---|---|---|
| 1. Windows tests | **Not done as asked.** `doctor distinguishes granted scopes…` passes now. The other 4 tests are **skipped** on Windows, not fixed. | `lib/phone/agent-device-proxy.test.ts:9` (`posixOnly`), `lib/selfhost.test.ts:109` (`skip: win32`) |
| 1. Other skips | 7 "hosted Turso" contract tests skip everywhere. CI has no test database, so they never run. | `lib/data/hosted-auth.test.ts:28` |
| 2. CI | **Mostly done.** typecheck, test and shellcheck run on each PR and each push to `main`. `cancel-in-progress` is on. The pnpm store is cached. Each job has a time limit. Runs take 39 to 58 s. | `.github/workflows/ci.yml`, `gh run list` |
| 2. Missing in CI | No `build` job. No `.next/cache`. `main` has no branch protection, so no check is required. | `ci.yml`; `gh api …/branches/main/protection` → 404 |
| 3. Linter and formatter | **Not done.** `pnpm lint` is only `tsc --noEmit` (TypeScript 7, 0.8 s). No oxlint, no ESLint, no formatter. | `package.json` |
| 3. Pre-push hook | **Done.** A plain git hook runs `pnpm lint` and `pnpm test`. `pnpm install` turns it on. | `.githooks/pre-push`, `scripts/install-hooks.mjs` |
| 4. Verify scripts | **Not done.** No `pnpm verify`, `verify:phone` or `verify:ui`. Four end-to-end harnesses exist, but as `.txt` files in `docs/e2e/*/`, so nothing runs them. | `docs/e2e/*/harness.ts.txt` |
| 5. Fast tests | **Done.** 122 test files, 724 tests, 18.5 s on this 16-core laptop (target was 30 s on 4 cores). A 5 s limit for each test. CI prints the 10 slowest. | `package.json` `--test-timeout=5000` |
| 6. Prebuild | **Not started.** No measurement of where the time goes. | `.devcontainer/phone/devcontainer.json`, `phone/scripts/prebuild.sh` |
| 7. Speed report in CI | **Not started.** Issue #31 (measure boot times) is still open. | `gh issue view 31` |

The 10 slowest tests now (this laptop): `doctor distinguishes granted scopes` 3.5 s,
`every runner file parses` 3.1 s, `the setup check loops 75 times` 2.1 s, `boot.sh sets a real screen` 1.6 s,
`emuly proxy checks its arguments` 1.5 s, `RUN starts an early emulator boot` 1.5 s,
`setup writes .runner-key with umask 077` 1.5 s, `ffmpeg makes a JPEG sheet` 1.2 s,
`emuly dev rejects bad arguments` 1.1 s, `the CLI updates itself only over https` 1.1 s.

## 2. Part A: local verification of server and runner pushes (`pnpm verify:push`) — first

This part comes first, because PR #52 (app-install push, links push) must be tested before merge.
It is also Part 4 of the issue.

### 2.1 Why

Unit tests use an in-memory SQLite file and call functions directly. They miss what happens
between the parts: the signed HTTP push, the real Next.js route, a network database, the SSE
stream and the browser. A Vercel deploy is slow and touches production. A local run can test
almost all of it.

### 2.2 Make the local run close to production

| Production | Local run | Why |
|---|---|---|
| Vercel functions, built code | `pnpm build`, then `node bin/server.mjs --production` on port 4321 | `next dev` compiles routes on demand and caches in other ways |
| Turso over the network, foreign keys can be off | `turso dev` (a local libSQL server) on a free port, all of `MIGRATIONS` applied | Network queries, real transactions, the same SQL dialect. It also tests the new migrations before production |
| Latency browser → `bom1` → Turso → codespace | An optional small TCP proxy that adds a fixed delay (for example 30 ms to the database) | Shows order and timing bugs that a 0 ms link hides |
| Runner in a codespace | The **real** runner modules (`apps.mjs`, `install-notifier.mjs`, `links-notifier.mjs`, `events.mjs`, `latest-queue.mjs`) on the laptop, with a fake adb and a fake download server | The push code is the code that ships |

Secrets: the script reads `EMULY_TOKEN_KEY` from `.env.local`. It never prints it. It makes a test
user and a test session in the local database only. It never connects to production.

### 2.3 Build

1. Move `docs/e2e/app-install-push/harness.ts.txt` and `docs/e2e/links-presence-push/harness.ts.txt`
   to `scripts/verify/` as real `.ts` files. Remove the hard-coded `C:/Users/ASUS/...` paths.
2. `scripts/verify/push.ts` starts the local database and the server, seeds a user, a session and
   a running phone, runs each scenario, and stops everything. It exits 0 only when all scenarios pass.
3. Each scenario checks three things: the HTTP result of each push, the database row, and the
   message that a real `EventSource` client gets from `/app/events`.
4. It prints one table: scenario, result, time. It writes a JSON log to `.verify/push.jsonl`
   (gitignored), not to `docs/`.
5. Add `"verify:push"` to `package.json`.

### 2.4 Scenarios (edge cases)

**Installs**
- One APK upload through every stage to `done`.
- Two URL installs at the same time. One ends while the network is down. Its `done` must arrive.
- Progress of two parallel installs: at most one push every 5 s for each install.
- Network down, then up: an old retry arrives after a newer state. The server keeps the newer state.
- Two operations with the same `createdAt` millisecond: one order wins both ways.
- The runner restarts during an install: `seq` continues from disk.
- `failed`, `cancelled` and `interrupted` installs.
- The phone stops during an install: the stream sends no install for that phone.

**Links and proxy**
- A link is added, its tunnel listens, the tunnel drops, the link is pruned after 60 s (fake clock).
- Laptop proxy on, the laptop drops, the proxy goes back to direct.
- `read()` fails 10 times: one log line, not 10.

**Security**
- A bad signature, another phone's key, the old server key (rotation), a missing header.
- A body over the limit in bytes (multi-byte text under the limit in characters).
- A push for a stopped phone, a deleted phone and an unknown codespace: `stale`.
- `/app/events?phone=` with another user's phone id: 404.

**Stream**
- An install or links push changes `installs` or `links` but not `version` (no page render).
- An agent `adb` row comes once as a log row and does not change `version`.
- The read delay is 400 ms after an action, 1.5 s up to 5 min, then 4 s.
- A reconnect with no change: the same `version`.

**Database**
- `EXPLAIN QUERY PLAN` for every hot read uses an index (no `SCAN` of `events` or `phone_app_installs`).
  This check also goes into `pnpm test` as a unit test, so a dropped index fails CI.

### 2.5 Done when

- `pnpm verify:push` passes on Windows and Linux in under 60 s.
- Each fixed bug of the PR #52 review has a scenario that failed before the fix.

### 2.6 Status (29 Nov 2026)

Done: `pnpm verify:push` (`scripts/verify/push.ts`) runs 22 scenarios. They all pass on Windows.
The shared runner pieces are in `scripts/verify/runner-sim.ts`. The two old harnesses are now
`scripts/verify/install-cli.ts` and `scripts/verify/links-cli.ts`. `lib/phone/hot-read-plans.test.ts` checks
the query plans in `pnpm test`, and it fails when `events_user_phone_id` is dropped.

Each server fix and runner fix of the PR #52 review was checked: with the code from before `7f3d9cc`,
7 scenarios fail (throttle, lost done, read-failure log, same-millisecond order, stopped-phone install,
byte limit, read delay).

Gaps:
- `sqld` has no Windows build. On Windows the server uses a local libSQL file, so there is no network
  hop. Linux and CI use `turso dev`. The table prints which database ran.
- The run takes about 90 s with the build (about 75 s of scenarios), not 60 s. The throttle and
  read-delay scenarios wait on real 5 s and 4 s timers.
- The server runs with `VERCEL=1`, as in production. Without it, `instrumentation.ts` asks GitHub about
  each running phone each 60 s, and the fake token ends the test session.
- The open-tunnel state uses a real TCP server since 2.7 (the `listening` option).
- The 1.5 s read tier is checked with `--slow` (2.7).

### 2.7 Part A follow-ups (status 29 Nov 2026)

1. **Done: real listening tunnel on any OS.** `createLinks` in `phone/runner/links.mjs` takes a
   `listening` option (default: the `/proc/net/tcp` reader). `lib/phone/runner-links.test.ts` tests it.
   `pnpm verify:push` opens a real TCP server on a free port and checks: link waits → tunnel open →
   tunnel stops → pruned after `LINK_LOST_MS` (fake `now` in `prune`), on the HTTP answers, the
   `phone_links_state` row and the stream. `RUNNER_VERSION` is 47.
2. **Done: `--slow` flag.** It adds the 1.5 s read tier: an agent action, a 31 s wait, then heartbeat
   gaps of 1200 to 2200 ms. CI runs with `--slow`.
3. **Done: one Linux run with `turso dev`** (29 Nov 2026), in a Docker Sandboxes cloud sandbox, not a
   codespace (see 2.8). `pnpm verify:push --slow` 24/24 and `pnpm verify:ui` 6/6 passed on
   `turso dev (sqld over HTTP)`. The run found that the build needed `.env.local` and `.data/`; `world.ts`
   now sets both for the build. Later the Linux CI job (Part E) does this on each push.

The start code (build, database, server, seed) is now `scripts/verify/world.ts`, shared by both scripts.

### 2.8 Linux runs in a cloud sandbox (use this when Linux is needed)

Use a Docker Sandboxes cloud sandbox, size **xl** (16 vCPU, 32 GiB), when a check needs Linux:
`turso dev` (sqld has no Windows build), a Linux-only runner path, or a check before a merge. It
replaces a codespace for this work: it starts in about a minute and uses the user's sandbox credits.
The repository is public, so the sandbox needs no GitHub token. Never put a token or a key into it.

From the laptop (PowerShell; in Git Bash set `MSYS_NO_PATHCONV=1` first, else `/home/...` paths break):

```sh
sbx --cloud create shell --name emuly-verify --cpus 16 --memory 32g   # prints the sandbox id
sbx --cloud cp scripts/verify/cloud-sandbox.sh <id>:/home/agent/cloud-sandbox.sh
sbx --cloud exec <id> bash /home/agent/cloud-sandbox.sh <branch>        # the branch must be pushed
sbx --cloud rm --force <id>                                             # always remove it after
```

`scripts/verify/cloud-sandbox.sh` installs xz, Node, `sqld`, the turso CLI, pnpm and Chromium, clones
the branch, then runs `pnpm verify:push --slow` and `pnpm verify:ui`. Exit 0 only when both pass.
A full run takes about 6 minutes. The shapes are micro, small, medium, large and xl; a wrong
`--cpus`/`--memory` pair lists them.

If `sbx` says "daemon exited unexpectedly ... containerd.sock.ttrpc: The file cannot be accessed by the
system", a stale socket from an old daemon blocks it. Windows cannot delete that file. Rename the folder
`%LOCALAPPDATA%\DockerSandboxes\sandboxes\state\sandboxd\containerd` (for example to `containerd.old`),
then run `sbx ls` again.

## 3. Part B: page checks in a browser (`pnpm verify:ui`)

Reuse the start code of `scripts/verify/push.ts` (database, production build, seed, `VERCEL=1`,
fresh test keys). Move it to `scripts/verify/world.ts` so both scripts share it. Use
`scripts/verify/runner-sim.ts` for the pushes.

1. Start the production build on a free port against the local database of Part A.
2. Playwright (dev dependency, Chromium only). Set the seeded session cookie `emuly_session`
   (`EMULY_COOKIE_INSECURE=1`) on the context; no GitHub sign-in.
3. Open `/app` and the phone page of the running phone at 1280×800 and 375×812. Save screenshots
   to `.verify/ui/` (gitignored).
4. Drive the page with real runner pushes: install stages (upload → succeeded, failed, cancelled)
   and links states (wait, open, relay, laptop proxy, direct). Check that the Apps and Links panels
   change with no reload and no page render: count the RSC (`?_rsc=`) requests; expect 0.
5. An agent adb row: the Log tab shows it once; the action mark shows on the screen.
6. Install backstop: stop the pushes. With Playwright's fake clock, after 60 s the panel asks once,
   after 120 s again.
7. A stopped phone: its install panel is empty; a push for it changes nothing.
8. Fail on any console error and on any failed request except the expected 404s.
9. Print one table (scenario, result, time), write `.verify/ui.jsonl`, add `"verify:ui"` to `package.json`.

Done when: it passes in under 90 s on Windows and Linux, and the screenshots show each panel state.
The phone video needs a runner, so the video area is not checked here (Part C checks it).

**Status (29 Nov 2026):** `pnpm verify:ui` (`scripts/verify/ui.ts`) runs 6 scenarios; all pass on
Windows in about 60 s. Notes:
- The page's runner calls (`/v1/phones/<id>/apps`, `app-installs`, `links`, `proxy`, `screen.png`) go
  to a fake runner in `page.route`. The pushes go to the real `/api/runner/events`.
- `EMULY_BASE_URL` is `https://127.0.0.1:<port>` (the server stays on http), because the page turns
  the push on only for an https base (`runnerEventsUrl`).
- The seed adds a plan (else `/app` goes to `/app/welcome`), a fake GitHub token that does not expire
  (an expired one makes the server refresh it, and a failed refresh deletes the sessions), and a far
  `user_syncs.next_at` (no GitHub sync from the pages).
- The video ticket gets 403 (no runner), so the screen shows "Phone stopped". Those errors are ignored.
- The agent action mark: the check sees the action reach the overlay (`emuly:actions`) once. Drawing the
  mark needs the video (Part C).
- The `VERCEL=1` analytics scripts are stubbed; only Vercel serves them.

## 4. Part C: real phone check (`pnpm verify:phone`)

1. Use the `emuly` CLI with an agent key from a file (never an argument).
2. Start or reuse a phone. Wait for boot. Check that `runner_version` is the version in
   `phone/runner/contracts.mjs`.
3. Take a screenshot. Check that the stream sends frames.
4. Install one APK, then two URL installs at the same time. Check each final state on the server.
5. Open one port link. Check the Links panel state.
6. Stop the phone. Save the screenshot and a pass/fail table to `.verify/phone/`.
7. It never deletes a phone. A delete is the user's decision.

Needs: a GitHub account with Codespaces, and production migrated to the server version.
Cost: one 4-core codespace ($0.36 an hour) for about 15 min, about $0.09 a run, plus storage while the phone exists.

## 5. Part D: `pnpm verify` (one command)

- Runs `lint`, `test`, `build` and `verify:push` in parallel where they do not share files.
  `build` and `verify:push` share `.next`, so `verify:push` runs after `build`.
- Prints one table: step, result, time. Exits with the first failure code.
- AGENTS.md and `content/skills/emuly-playbook` name it (raise `AGENT_RUNBOOK_VERSION`).

## 6. Part E: CI gaps

1. Add a `build` job with safe test env values (no real secrets). Cache `.next/cache`,
   keyed on the lockfile and the source hash. Budget: 3 min.
2. Add a `verify-push` job (Part A) on Linux. Budget: 2 min.
3. Hosted Turso contract tests: make a separate disposable Turso database for CI, with its URL and
   token as repository secrets. Run those 7 tests in their own job. Needs the user: a Turso database
   and two secrets. Cost: $0 on the Turso free plan.
4. Branch protection on `main` with the CI jobs as required checks. Needs the user: today work is
   pushed straight to `main` (memory: push-to-main), so a required check changes that flow.
   Decide before turning it on.

## 7. Part F: Windows tests without skips (issue Part 1)

The 4 skipped tests test POSIX behaviour (file modes, a shell script, `:`-separated PATH).

- `PATH lookup finds only executable files`, `the daemon sees the SDK on PATH`, `the proxy gets its own daemon state directory`
  (`agent-device-proxy.test.ts`): the runner runs only on Linux. Pass `platform`, `delimiter` and
  a file-mode check into `findOnPath`, `proxyEnv` and `daemonStateDir`, so the test gives POSIX
  values on any OS. Then the tests run on Windows too.
- `selfHostTokenKey … repairs a bad file` (`selfhost.test.ts`): find the root cause on Windows
  (most likely the `0o600` mode check). Make the mode check a parameter, or test only the repair
  path on Windows and the mode path on Linux, as two named tests. No skip.

Done when: `pnpm test` shows 0 skipped on Windows and Linux, except the hosted Turso tests when
no test database is set (Part E3 runs them in CI).

## 8. Part G: oxlint (issue Part 3)

1. Add `oxlint` as a dev dependency. Run it with the default rules plus `react`, `react-hooks`,
   `typescript` and `import` plugins. Count the findings for each rule.
2. Turn on each rule that finds 0 problems or only real problems. Fix the real problems in the same PR.
   Leave a rule off when its findings are noise, and list it in the PR with the reason.
   First rules to turn on: `react-hooks/exhaustive-deps`, `react-hooks/rules-of-hooks`, `no-empty`
   (with a comment allowed), `no-unused-vars`, `no-constant-condition`.
3. `pnpm lint` runs `tsc --noEmit` and `oxlint`. The pre-push hook and CI then run it too.
4. Budget: oxlint under 1 s for the repo.
5. A formatter (oxfmt) is a separate PR, only if it changes few files.

## 9. Part H: prebuild time (issue Part 6)

1. Measure first: add `date +%s` marks to `phone/scripts/prebuild.sh` for each step (SDK, system
   image, emulator, AVD, snapshot). Read the prebuild log for one run.
2. Then cache or pre-pack the slowest step. Do not download a part again if it did not change.
3. Target: under 15 min. Check that a new phone still boots.

Needs: the codespace prebuild settings on GitHub (user's account).

## 10. Part I: speed report in CI (issue Part 7)

- A manual and weekly workflow that runs `pnpm verify:phone` and records codespace start,
  setup, Android boot and first frame. It reuses the method of issue #31.
- It writes the numbers to the job summary and compares them with the last run.
- Needs: a GitHub token with the `codespace` scope as a secret, and an agent key. Cost: about
  $0.09 a run, about $0.40 a month when it runs weekly.

## 11. Order and size

| # | Part | PR | Needs the user |
|---|---|---|---|
| 1 | A `verify:push` | in PR #52 (it tests that PR) | no |
| 2 | B `verify:ui` | in PR #52 | no |
| 3 | C `verify:phone` | in PR #52, run once before merge | production migration |
| 4 | D `pnpm verify` | small PR | no |
| 5 | E CI gaps | small PR | Turso test database, branch protection decision |
| 6 | F Windows tests | small PR | no |
| 7 | G oxlint | small PR | no |
| 8 | H prebuild | small PR | prebuild settings |
| 9 | I speed report | small PR, closes #34 | token and agent key secrets |
