# Cloudflare edge Worker: tried, not chosen (December 2026)

## What we tried
A Cloudflare Worker in front of the hot agent routes (`POST /v1/phones/{id}/adb`, `GET /ui`, `GET /screenshot`).
The Worker checked the agent key, signed a one-use command ticket and called the runner in the codespace
directly. Any doubt sent the call on to Emuly. The aim was to cut Vercel function time for these calls.

## What we found
- It worked: replies were the same bytes as Emuly's, and fallback, activity and diagnostics were correct.
- On the Cloudflare Free plan, Cloudflare served Indian users from a European location. Each call then went
  India → Europe → the codespace in India, and calls were slower than Vercel `bom1`.

## Decision
Not chosen. Removed from `dev`. Two parts stayed, because they help without the Worker:
- the `wait_for` hold cap with `retry_after`, and the top-level `done` in wait replies;
- the preview-only Vercel protection bypass in the runner events file, so runners on a protected preview
  deployment can report.

## When to look again
- A Cloudflare plan or product that serves India from an Indian location, or
- traffic that comes mostly from outside India.
Measure the location (`/cdn-cgi/trace`, `colo=`) and latency against Vercel before any DNS change.

The full work is on the local branch `cloudflare-edge-experiment` (not pushed). It has a restore guide.
