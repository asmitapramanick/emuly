import { test } from "node:test";
import assert from "node:assert/strict";
import type { Client } from "@libsql/client";
import { applyEdgeUsage, parseEdgeRecords } from "./edge-usage.ts";
import { createEdgeUsage, edgeRecord } from "../../phone/runner/edge-usage.mjs";

function fakeDb() {
  const writes: unknown[] = [];
  const database = {
    async execute({ sql }: { sql: string }) {
      if (sql.includes("FROM phones")) return { rows: [{ id: "ph_a", user_id: 7 }] };
      if (sql.includes("FROM agent_keys")) return { rows: [{ id: 3 }] };
      return { rows: [] };
    },
    async batch(statements: unknown[]) { writes.push(...statements); return []; },
  } as unknown as Client;
  return { database, writes };
}

test("a usage batch writes rows only for the signing phone, its owner's keys and calls the edge answered", async () => {
  const payload = { phoneId: "ph_a", userId: 7, keyId: 3, note: "tap" };
  const records = parseEdgeRecords([
    edgeRecord({ payload, method: "POST", path: "/adb", body: Buffer.from(JSON.stringify({ args: ["shell", "echo", "x"] })), status: 200, ms: 40, bytesIn: 9, bytesOut: 9, reply: { exit_code: 0 } }),
    edgeRecord({ payload, method: "GET", path: "/ui?all=1", body: Buffer.alloc(0), status: 200, ms: 40, bytesIn: 0, bytesOut: 9 }),
    // Sent on to Emuly, which counts it itself.
    edgeRecord({ payload, method: "POST", path: "/adb", body: Buffer.from("{}"), status: 409, ms: 1, bytesIn: 2, bytesOut: 9, reply: { ran: false } }),
    // Another user's key, and another phone.
    edgeRecord({ payload: { ...payload, keyId: 99 }, method: "GET", path: "/ui", body: Buffer.alloc(0), status: 200, ms: 1, bytesIn: 0, bytesOut: 1 }),
    edgeRecord({ payload: { ...payload, phoneId: "ph_b" }, method: "GET", path: "/ui", body: Buffer.alloc(0), status: 200, ms: 1, bytesIn: 0, bytesOut: 1 }),
  ])!;
  const { database, writes } = fakeDb();
  const adb: unknown[] = [], actions: unknown[] = [], counts: unknown[] = [];
  const result = await applyEdgeUsage("phone-a", records, { database, clock: () => 1_000,
    recordAdb: async row => { adb.push(row); }, recordAction: async row => { actions.push(row); }, count: call => counts.push(call) });
  assert.equal(result, "applied");
  assert.deepEqual(adb, [{ userId: 7, phoneId: "ph_a", args: ["shell", "echo", "x"], agentKeyId: 3, exitCode: 0, note: "tap", at: 1_000 }]);
  assert.deepEqual(actions, [{ userId: 7, phoneId: "ph_a", agentKeyId: 3, label: "Read the UI tree", command: "GET ui?all=1", note: "tap", at: 1_000 }]);
  assert.equal(counts.length, 2);
  assert.equal(writes.length, 2);
});

test("the runner sends a batch 5 s after its first record, or at once when it is full", () => {
  const sent: unknown[][] = [];
  const timers: (() => void)[] = [];
  const usage = createEdgeUsage({ send: (batch: unknown[]) => { sent.push(batch); }, max: 2, timer: ((fn: () => void) => { timers.push(fn); return undefined; }) as never });
  usage.record({ a: 1 });
  assert.equal(sent.length, 0);
  timers[0]!();
  assert.equal(sent.length, 1);
  usage.record({ a: 2 }); usage.record({ a: 3 });
  assert.equal(sent.length, 2);
});
