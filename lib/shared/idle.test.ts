import { test } from "node:test";
import assert from "node:assert/strict";
import { AWAKE_MARGIN_MIN, IDLE_MAX, IDLE_MIN, awakeEveryMs } from "./idle.ts";

test("awakeEveryMs pings before GitHub's limit for each timeout", () => {
  const min = (value: number) => awakeEveryMs(value) / 60_000;
  assert.equal(min(240), 210);
  assert.equal(min(120), 90);
  assert.equal(min(30), 15);
  assert.equal(min(15), 7);
  assert.equal(min(5), 2);
  for (let idle = IDLE_MIN; idle <= IDLE_MAX; idle++) {
    assert.ok(min(idle) <= idle / 2 || min(idle) === idle - AWAKE_MARGIN_MIN, `${idle}: at least half the timeout or 30 min is left`);
    assert.ok(min(idle) >= 2, `${idle}: never more often than each 2 min`);
    if (idle >= 2 * AWAKE_MARGIN_MIN) assert.equal(min(idle), idle - AWAKE_MARGIN_MIN);
  }
});

test("a bad timeout value falls back to the safe 2 min (half of 5)", () => {
  for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(awakeEveryMs(bad), 2 * 60_000);
});
