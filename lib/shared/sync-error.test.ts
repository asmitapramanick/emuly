import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHubError } from "../github/github.ts";
import { syncError } from "./sync-error.ts";

test("sync maps expired GitHub sign-in to reconnect", () => {
  assert.deepEqual(syncError(new GitHubError("Bad credentials", 401)), {
    kind: "signin", message: "GitHub sign-in expired.",
  });
});

test("sync maps billing to quota and rate limits to busy, with the delay or one minute", () => {
  // lib/github/github-reason.test.ts owns which errors count as billing or busy.
  assert.deepEqual(syncError(new GitHubError("Payment required", 402)), {
    kind: "quota", message: "Your Codespaces hours or spending limit ran out.",
  });
  assert.deepEqual(syncError(new GitHubError("Slow down", 429)), { kind: "busy", message: "GitHub is busy.", retryAfter: 60 });
  assert.deepEqual(syncError(new GitHubError("Forbidden", 403, 15)), { kind: "busy", message: "GitHub is busy.", retryAfter: 15 });
});

test("sync shortens and redacts other GitHub errors and keeps the non-GitHub fallback", () => {
  assert.deepEqual(syncError(new GitHubError("Permission denied. More technical details.", 403)), {
    kind: "other", message: "Permission denied.",
  });
  assert.deepEqual(syncError(new GitHubError(`Rejected ghp_${"a".repeat(30)}. Details.`, 500)), {
    kind: "other", message: "Rejected [redacted].",
  });
  assert.deepEqual(syncError(new GitHubError("x".repeat(150), 500)), {
    kind: "other", message: `${"x".repeat(117)}…`,
  });
  for (const error of [new Error("Private network details"), null]) {
    assert.deepEqual(syncError(error), {
      kind: "other", message: "Phone state could not be refreshed. Try again shortly.",
    });
  }
});
