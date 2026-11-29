# Plan: push app install state, stop the `/app-events` poll

Date: 29 Nov 2026. Status: steps 1 to 5 built on branch `app-install-push` (runner 42). Steps 6 and 7 are open.

Differences from the plan: the runner throttles every repeated stage (5 s), also `uploading`, not only `downloading`. The HTTP result of an applied event is `"applied"`, as for boot events.

## 1. Why

The Apps panel opens `GET /v1/phones/[id]/app-events` (SSE). Every 1.5 s, with no quiet slowdown, the stream does 3 steps:

1. A session check in Turso.
2. `findPhone` in Turso.
3. `GET /app-installs` on the runner, through the codespace tunnel, then a JSON parse.

That is 120 steps each minute for each open phone tab **while an install runs**. Correction (29 Nov): `components/phone/phone-apps.tsx` opens the stream only when an operation is not final (`active`), so a tab with no install makes no calls. During a browser upload the stream still runs, but the panel ignores its messages (`transferRunning`), so those calls are pure waste. Step 3 is the most costly: it is the longest network trip (Vercel `bom1` → codespace) and Vercel parses the reply each time.

The runner already pushes boot events to `POST /api/runner/events` (`phone/runner/events.mjs` → `lib/phone/runner-events.ts`). This plan uses the same signed channel for install state.

**Goal:** a page with no install running makes 0 runner calls for installs. A page with an install running gets each stage change in about 1 s.

## 2. Design

### 2.1 Data flow

```
runner apps.mjs  ──save(record)──▶  install notifier (latest wins, throttled)
                                          │ signed POST, type "install.state"
                                          ▼
                     /api/runner/events  →  applyInstallEvent (pure core + one SQL batch)
                                          │ UPSERT phone_app_installs, bump user_changes.install_version
                                          ▼
                     /app/events SSE (dashboardEventReader) reads install_version
                                          │ message { version, installs, ... }
                                          ▼
                     PhoneRefresh: router.refresh() only when `version` changed
                                   window event "emuly:installs" for the Apps panel
```

### 2.2 Decisions and the reasons

| # | Decision | Reason |
|---|---|---|
| D1 | A new table `phone_app_installs`, one row for each phone (the latest operation only). | The Apps panel shows only the latest operation (`operations[0]`). One row is a bounded size. |
| D2 | A **separate** counter `user_changes.install_version`. Do **not** bump `version`. | Each `version` change causes `router.refresh()`, which is a full page render. A push that caused a render would cost more CPU than the poll costs now. |
| D3 | The runner pushes on each **stage** change. For `downloading`, it also pushes progress, at most once each 3 s. For `uploading`, it never pushes bytes. | The browser sends the chunks itself, so it already knows the upload progress (`transferRunning`). Download progress (URL source) is known only on the runner. |
| D4 | Each record gets `seq`, a counter that `save()` raises. `seq` is stored in `operation.json`. The server applies an event only when `seq` is higher than the stored one, or when the operation id is new. | Retries can arrive out of order. `seq` survives a runner restart because it is on disk. We do not use a runner clock (same rule as boot events). |
| D5 | The notifier keeps one pending state for each operation (latest wins). It never blocks `save()` or the install. | A slow or broken network must not slow down an install. A newer state makes an older unsent state useless. |
| D6 | The server checks the event with `parseAppInstall` (the same function the poll uses) and limits the body to 4 KiB for this type. Boot events keep the 1 KiB limit. | One shape check for poll and push. `message` can be up to 2048 chars. |
| D7 | The server maps the codespace to a phone with `state = 'running'`, as boot events do. An event for a stopped, deleted or unknown phone is `stale`. | The user controls the codespace, so an event can be false. The damage must stay inside that user's own phone. |
| D8 | Old runners (version < 42) keep the `/app-events` SSE. The page picks push or poll from `phones.runner_version`. | Running phones update the runner only on the next start. The poll route goes away later (step 7). |
| D9 | One client backstop: while a non-final operation shows and no push comes for 60 s, the page does one `GET /app-installs`. | Push is a hint, as for boot events. A lost event must not leave a stuck progress bar forever. This is 1 call each minute only during an install, not 40. |

### 2.3 Schema (append to `MIGRATIONS`)

```sql
CREATE TABLE phone_app_installs (
  phone_id TEXT PRIMARY KEY,           -- phones.id
  user_id INTEGER NOT NULL,
  operation_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  state TEXT NOT NULL,                 -- the parsed AppInstall as JSON, max 4 KiB
  received_at INTEGER NOT NULL         -- server clock, ms
);
ALTER TABLE user_changes ADD COLUMN install_version INTEGER NOT NULL DEFAULT 0;
```

- No secret column, so `seal` and `lib/auth/reencrypt.ts` do not apply. The filename is user data, but it already goes to the browser.
- `lib/data/purge-deleted-phones.ts` must delete `phone_app_installs` rows itself (foreign keys can be off on Turso).
- `lib/data/import-database.ts` skips `phone_app_installs`, as it skips `user_changes`.
- Migrate production **before** the push of code that reads `install_version`.

### 2.4 Module layout (deep modules, a pure core)

| File | What it holds | Interface |
|---|---|---|
| `phone/runner/install-notifier.mjs` (new) | The latest-wins queue, the 3 s throttle, the send through `events.send`. | `createInstallNotifier({ send, clock, pause })` → `{ notify(view), flush() }` |
| `phone/runner/events.mjs` | Add the type `install.state`. Its body carries `{ type, operation }`. Retry stays, but the notifier drops a retry when a newer state for that operation waits. | `send(type, payload)` |
| `phone/runner/apps.mjs` | `save()` raises `record.seq` and calls `onChange(view(record))`. Nothing else changes. | new option `onChange` |
| `lib/phone/install-events.ts` (new) | **Pure core:** `decideInstallEvent(stored, incoming)` → `"apply" \| "stale" \| "already"`. Shell: `applyInstallEvent(db, codespace, operation, clock)`, one SQL batch (UPSERT with the `seq` guard, then bump `install_version`). | 2 exports |
| `lib/phone/runner-events.ts` | `parseEvent` accepts `install.state`. A type table sends each type to its handler (boot or install). | unchanged `handleRunnerEvent` |
| `lib/phone/dashboard-events.ts` | Reads `version` and `install_version`. It reads the installs only when `install_version` changed. Message: `{ version, phones, events, syncError, installs }`. | unchanged signature |
| `components/phone/phone-mutations.tsx` | `PhoneRefresh` refreshes only when `message.version` changed. It sends `emuly:installs` with `installs`. | — |
| `components/phone/phone-apps.tsx` | Listens to `emuly:installs` when `runner_version >= 42`. Else it opens the old SSE. Backstop D9. | — |
| `lib/phone/install-view.ts` (new, pure) | `nextInstallView(current, incoming, now)`: which operation the panel shows, the dismissed id, and whether the backstop is due. | 1 export |

The `decideInstallEvent` rule as a table:

| Stored row | Incoming | Result |
|---|---|---|
| none | any | apply |
| other `operation_id` | newer operation (any seq) | apply (a new install replaces the old one) |
| same operation, `seq` lower or equal | — | `already` when equal, else `stale` |
| same operation, `seq` higher | — | apply |

"Newer operation" is the incoming `createdAt` ≥ the stored `createdAt`. An older operation that arrives late is `stale`.

## 3. Edge cases

| # | Case | Expected result |
|---|---|---|
| E1 | Events arrive out of order (retry of seq 3 after seq 5). | seq 3 is `stale`. The row keeps seq 5. |
| E2 | The same event arrives twice. | `already`. `install_version` does not change, so no SSE message. |
| E3 | The runner restarts during `installing`. | `cleanup()` sets `interrupted` with seq + 1 (from disk). The page shows "interrupted". |
| E4 | The runner restarts and `operation.json` is lost (`/tmp` wiped). | The files are under `ROOT/data/app-installs` on `/workspaces`, so they survive. If they are lost, the next install has a new id and replaces the row. |
| E5 | The network is down for 3 min during an install. | The install goes on. The notifier sends only the latest state when the network is back. The D9 backstop fixes the page before that. |
| E6 | `.events` file is missing (self-host on localhost, push off). | `notify` does nothing. `runner_version` is still 42, so the page needs a fallback: the server sends `install_push: false` in the phone row when `runnerEventsUrl()` is undefined, and the page uses the poll. |
| E7 | An event for a phone that is stopped, deleted, or of another user. | `stale`. No row changes. The codespace name maps to only one phone. |
| E8 | A forged event with a bad signature. | 401, as for boot events. |
| E9 | A body with a bad stage, a 3000-char message, or a 5 KiB body. | 400. Nothing is stored. |
| E10 | Two tabs show the same phone. | Both get the same SSE message. No extra runner call. |
| E11 | A download with many progress steps. | At most 1 push each 3 s, plus each stage change. |
| E12 | The browser uploads (`transferRunning`). | The panel ignores pushes for that operation until the upload ends, as it ignores SSE now. |
| E13 | The user dismissed the operation in the panel. | `nextInstallView` keeps it hidden after a later push with the same id. A new id shows again. |
| E14 | An agent installs through `/v1`, with no tab open. | Pushes happen and the row updates (a few writes for each install). The `/v1` GET still reads the runner, so agents see no change. |
| E15 | The phone stops, then starts with a new runner. | The old row stays until a new operation replaces it. The panel shows a final stage, which is correct. |
| E16 | Phone deleted, then purged. | `purge-deleted-phones` deletes the row. |
| E17 | Key rotation of the server secret. | `signedByPhone` already checks all keys. No change. |
| E18 | The Turso write fails. | The handler answers 503. The runner retries. The page backstop covers the gap. |
| E19 | An old runner (41) on a new server. | The page uses the old SSE. The server never gets `install.state` from it. |
| E20 | A new runner (42) on an old server (deploy order wrong). | The server answers 400 `bad_event`. The runner does not retry a 4xx. The page still uses the poll until the server supports `install_push`. Deploy the server first. |

## 4. Tests

Rules: test behaviour, not the inner calls. Use a real SQLite database for SQL. No test-only exports. Each test name says the behaviour.

### 4.1 Pure core (fast, no mocks)

- `lib/phone/install-events.test.ts`: one table test over the `decideInstallEvent` table above, plus E1, E2 and an older operation after a newer one.
- `lib/phone/install-view.test.ts`: E12, E13, and "backstop is due after 60 s with no push only while the stage is not final".

### 4.2 Server shell (real database)

- `lib/phone/runner-events.test.ts` (extend):
  - A signed `install.state` for a running phone stores the row and raises `install_version` by 1, and `version` stays the same.
  - E7: a stopped phone, a deleted phone, an unknown codespace → `stale`, no row.
  - E8, E9: the status codes, and nothing stored.
  - The boot body limit stays 1 KiB, and the install limit is 4 KiB.
  - E18: a failed write answers 503.
- `lib/phone/dashboard-events.test.ts` (extend):
  - An install change gives a message with `installs` and the same `version`.
  - No change gives a heartbeat and no install read (count the queries through the real database wrapper).
  - Another user's install never shows in the message.
- `lib/data/purge-deleted-phones.test.ts` (extend): E16.
- Migration test: the new entry runs on a database at the old version.

### 4.3 Runner

- `phone/runner/install-notifier.test.mjs` (new), with a fake clock and a fake `send`:
  - Latest wins: 5 notifies during one slow send cause 1 more send, with the last state.
  - Throttle: download progress at most once each 3 s, but a stage change goes at once.
  - A failed send never throws into `save()`.
  - E5: the network comes back and only the newest state is sent.
- `lib/phone/phone-apps-runner.test.ts` (extend): `save()` raises `seq`, `seq` survives a new `createApps` on the same folder (E3), and each stage calls `onChange` once.

### 4.4 Client

- Keep the logic in `install-view.ts` (tested in 4.1). The components only wire events.
- `PhoneRefresh`: move the "refresh only when `version` changed" check into a pure function and test it.

### 4.5 Manual check on a real phone (after deploy)

1. Upload an APK in the browser. The stages show in order. The network tab shows no `/app-events` request.
2. Install from a URL through the CLI with the phone page open. Progress shows about every 3 s.
3. Stop the network on the codespace during an install (`iptables` drop to Vercel), then start it again. The page catches up.
4. Restart the runner during `installing`. The page shows "interrupted".
5. Open two tabs. Both update.
6. A phone with runner 41 still shows install progress through the old SSE.

### 4.6 Measure

- Before: save the 12-hour Observability table for `/v1/phones/[id]/app-events` and `/app/events`.
- After 12 hours on runner 42: `/app-events` calls fall to near 0. `/api/runner/events` rises by a few calls for each install. `/app/events` CPU should not rise.

## 5. Order of work

Each step is one commit. Lint, test and build pass at each step.

1. **Migration** (`phone_app_installs`, `install_version`), purge and import changes, and their tests. Migrate production.
2. **Server:** `install-events.ts`, the `install.state` type in `runner-events.ts`, and their tests.
3. **SSE:** `dashboard-events.ts` sends `installs` and `version`. `PhoneRefresh` refreshes only on a `version` change. This step also cuts renders today (part of fix C1).
4. **Runner:** `seq`, `onChange`, `install-notifier.mjs`, `install.state` in `events.mjs`. Raise `RUNNER_VERSION` to 42 in `contracts.mjs`. Tests.
5. **Client:** the Apps panel uses the push when `runner_version >= 42` and `install_push` is true. Else it uses the poll. Backstop D9.
6. **Deploy and check** (4.5, 4.6). Deploy the server before any phone gets runner 42 (E20).
7. **Later:** when no running phone has a runner below 42, delete `app/v1/phones/[id]/app-events/route.ts` and the poll code in `phone-apps.tsx`.

## 6. Out of scope

- Fix B1 (merge `/actions` into `/app/events`) and fix B5 (links push). They can use the same `install_version` idea later.
- The `/v1` app-installs API for agents. It still reads the runner directly.
