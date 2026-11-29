import { test } from "node:test";
import assert from "node:assert/strict";
import { bearerValue } from "./agent.ts";

test("only a bearer authorization counts as an agent credential", () => {
  assert.equal(bearerValue("Bearer abc123"), "abc123");
  assert.equal(bearerValue("bearer abc123"), "abc123");
  assert.equal(bearerValue("  Bearer abc123  "), "abc123");
  for (const value of [null, "abc123", "Basic abc123", "Bearer "]) assert.equal(bearerValue(value), null, String(value));
});
