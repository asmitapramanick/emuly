# API discovery plan: `GET /v1` index and OpenAPI

Date: 5 Dec 2026. Branch: `dev`. All tests are local (localhost:4321). Push only after you approve the diff.

## Goal

An agent with no skill installed can find every Emuly route and learn how to call it:

```
GET /v1                       → short list: method, path, one-line summary, docs link
GET /v1?route=POST /v1/phones/{id}/adb   → one route in full: params, body, reply, errors, example
GET /v1/openapi.json          → the full OpenAPI 3.1 file, for tools and SDK generators
```

## Today

- The skill explains the routes, but only for agents that installed it.
- A wrong path returns the list of routes (`lib/v1-routes.ts`), with no details.
- Request bodies are checked by hand in each handler. There is no schema library and no OpenAPI.

## Design

**One source of truth: `lib/v1-api-spec.ts`**
- One entry for each route: method, path, summary, auth (key or session), path and query params, body fields (name, type, required, limits), reply example, error codes, and the skill page link.
- `V1_ROUTES` (wrong-path reply) is built from it. It is no longer a separate list.
- Plain TypeScript objects. No new package.

**`GET /v1` (index)**
- Short on purpose, so it costs an agent few tokens: about 70 lines of `method path: summary`.
- Also gives: links to `openapi.json` and the skill, the auth header to use, and the base URL.
- `?route=<method path>` returns one route in full. Agents fetch only what they need.
- No auth: the route list is already public (wrong-path reply, open source). It holds no user data.

**`GET /v1/openapi.json`**
- OpenAPI 3.1, built from the spec once when the module loads.
- Includes the bearer key security scheme and the shared error shape (`error`, `message`, `fix`, `docs`).

**Speed**
- Both replies are static per deploy: no database, no runner.
- `Cache-Control: public, max-age=300` and an `ETag`, so repeat reads cost one small 304.

## Keeping it correct (tests)

| Test | Catches |
|---|---|
| Each route file in `app/v1/` has a spec entry, and each spec entry has a route file | A new route with no docs, or docs for a removed route |
| The OpenAPI file passes a 3.1 structure check | A broken file |
| For each route with a body, the spec's example body passes the handler's own check | Spec fields that drifted from the code |
| A missing required field gives a 400 whose `field` is in the spec | Same |
| Each `docs` link points to a skill file that exists | Dead links |
| `GET /v1` stays under a size limit (for example 8 KB) | An index that grows too big for agents |

## Work

1. Write `lib/v1-api-spec.ts` for all ~65 routes. Start from the handlers and the skill pages.
2. Build `V1_ROUTES` from it. Keep `lib/v1-routes.test.ts` passing.
3. Add `app/v1/route.ts` (`GET /v1`) and `app/v1/openapi.json/route.ts`.
4. Add the tests above.
5. Skill: `SKILL.md` says "Not sure of a route? `GET /v1`". Raise `AGENT_RUNBOOK_VERSION`.
6. CLI: `emuly api [route]` prints the index or one route.
7. Wrong-path and error replies add `"index": "/v1"`.
8. `pnpm lint`, `pnpm test`, `pnpm build`.

## Local test (localhost:4321)

| Case | Pass when |
|---|---|
| `GET /v1` with no key | 200, full list, under 8 KB |
| `GET /v1?route=POST /v1/phones/{id}/adb` | Full detail with an example |
| `GET /v1?route=bad` | 404 with the nearest routes |
| `GET /v1/openapi.json` | Valid OpenAPI 3.1; loads in an OpenAPI viewer |
| Repeat with `If-None-Match` | 304 |
| A fresh agent with no skill, only the base URL | Finds and starts a phone and takes a screenshot with no help |
| `emuly api` | Same as `GET /v1` |

## Local test results (5 Dec 2026)

| Case | Result |
|---|---|
| `GET /v1` with no key | Pass: 200, 6379 bytes, `Cache-Control: public, max-age=300`, ETag |
| `GET /v1?route=POST /v1/phones/{id}/adb` | Pass: body fields, example, reply, errors, docs link |
| `GET /v1?route=bad` | Pass: 404 with `near` and `index` |
| `GET /v1/openapi.json` | Pass: 200, 37 KB, structure test passes. Not loaded in an OpenAPI viewer |
| Repeat with `If-None-Match` | Pass: 304 |
| A fresh agent with no skill | Not run: it needs a phone and core-hours |
| `emuly api` | Pass: same JSON as `GET /v1`; `emuly api "GET /v1/phones/abc"` gives one route |
| Wrong path, wrong method | Pass: both replies have `"index": "/v1"` |

Found in the test: `proxy.ts` sent `/v1` (no trailing slash) to the login redirect. It now goes to the `/v1` guard.

## Order with TalkBack

Do this first. Then the TalkBack route is added to the spec like any other route, and its tests cover it from day one.

## Later

- Generate the skill's route tables from the spec, so the skill cannot drift either.
- A typed SDK generated from `openapi.json`.
