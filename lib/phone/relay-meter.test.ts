import assert from "node:assert/strict";
import { test } from "node:test";
import { validateStep } from "../diagnostics/diagnostic-contract.ts";
import { messageSize, relayStep } from "./relay-meter.ts";

const base = { stepId: "a".repeat(32), producer: "server", producerRunId: "b".repeat(32), sequence: 1, attempt: 1,
  outcome: "succeeded", errorCode: "none", quality: "observed_interval" };

test("an ended relay session makes a step that the contract accepts", () => {
  const start = Date.parse("2026-12-03T10:00:00.000Z");
  const step = relayStep(start, start + 125_400, 48_000_000, 7_200);
  assert.deepEqual(step, { startedAt: "2026-12-03T10:00:00.000Z", finishedAt: "2026-12-03T10:02:05.400Z", durationMs: 125_400,
    bytes: 48_000_000, count: 7_200 });
  assert.ok(validateStep({ ...base, code: "relay_video", ...step }));
});

test("values outside the contract bounds are clamped, so the step is never dropped", () => {
  const step = relayStep(1000, 500, 5e12, 250_000);
  assert.equal(step.durationMs, 0);
  assert.equal(step.bytes, 1e12);
  assert.equal(step.count, 100_000);
  assert.ok(validateStep({ ...base, code: "relay_frames", ...step }));
});

test("message size adds the parts of a fragmented message", () => {
  assert.equal(messageSize([Buffer.alloc(3), Buffer.alloc(4)]), 7);
  assert.equal(messageSize(new ArrayBuffer(9)), 9);
});
