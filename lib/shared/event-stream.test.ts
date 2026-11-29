import { test } from "node:test";
import assert from "node:assert/strict";
import { eventStream, HEARTBEAT } from "./event-stream.ts";

test("without a quiet interval a stream keeps one speed", async () => {
  const values: unknown[] = [{ v: 1 }, HEARTBEAT, HEARTBEAT, undefined];
  const reads: number[] = [];
  await eventStream(new Request("http://x/"), async () => { reads.push(Date.now()); return values.shift(); }, { intervalMs: 10 }).text();
  const gaps = reads.slice(1).map((at, i) => at - reads[i]);
  assert.ok(gaps.every(gap => gap < 100), `gaps ${gaps}`);
});

test("the first snapshot does not count as a change, a later new value does", async () => {
  const values: unknown[] = [{ v: 1 }, HEARTBEAT, { v: 2 }, HEARTBEAT, HEARTBEAT, undefined];
  const reads: number[] = [];
  const response = eventStream(new Request("http://x/"), async () => { reads.push(Date.now()); return values.shift(); },
    { intervalMs: 10, quietIntervalMs: 120, quietAfterMs: 1_000 });
  const text = await response.text();
  assert.equal(text, 'data: {"v":1}\n\n: heartbeat\n\ndata: {"v":2}\n\n: heartbeat\n\n: heartbeat\n\n');
  const gaps = reads.slice(1).map((at, i) => at - reads[i]);
  // Quiet after the first snapshot and the heartbeat. Fast after {"v":2} changed the value.
  assert.ok(gaps[0] >= 100 && gaps[1] >= 100, `quiet gaps ${gaps}`);
  assert.ok(gaps[2] < 100 && gaps[3] < 100 && gaps[4] < 100, `fast gaps ${gaps}`);
});

test("a delay option changes the wait the rules chose", async () => {
  const values: unknown[] = [{ v: 1 }, HEARTBEAT, HEARTBEAT, undefined];
  const reads: number[] = [];
  const asked: number[] = [];
  await eventStream(new Request("http://x/"), async () => { reads.push(Date.now()); return values.shift(); },
    { intervalMs: 500, delay: base => { asked.push(base); return 5; } }).text();
  assert.deepEqual(asked, [500, 500, 500]);
  const gaps = reads.slice(1).map((at, i) => at - reads[i]);
  assert.ok(gaps.every(gap => gap < 100), `gaps ${gaps}`);
});
