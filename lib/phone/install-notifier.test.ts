import { test } from "node:test";
import assert from "node:assert/strict";
import { createInstallNotifier } from "../../phone/runner/install-notifier.mjs";

type View = { id: string; stage: string; seq: number };
const view = (seq: number, stage = "uploading", id = "op-1"): View => ({ id, stage, seq });

test("five views during one slow send give exactly one more send, with the last view", async () => {
  const sent: number[] = [];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const notifier = createInstallNotifier({ clock: () => 0, pause: () => new Promise(() => {}), send: async (v: View) => {
    sent.push(v.seq);
    if (v.seq === 1) await first;
  } });
  notifier.notify(view(1, "uploading"));
  for (const seq of [2, 3, 4, 5, 6]) notifier.notify(view(seq, `stage-${seq}`));
  release();
  await notifier.idle();
  assert.deepEqual(sent, [1, 6]);
});

test("the same operation and stage goes at most once per throttle", async () => {
  let now = 0;
  const pauses: number[] = [];
  const sent: number[] = [];
  const notifier = createInstallNotifier({ clock: () => now, throttleMs: 5000,
    pause: async (ms: number) => { pauses.push(ms); now += ms; }, send: async (v: View) => { sent.push(v.seq); } });
  notifier.notify(view(1));
  now = 1000;
  notifier.notify(view(2));
  notifier.notify(view(3));
  await notifier.idle();
  assert.deepEqual(sent, [1, 3]);
  assert.deepEqual(pauses, [4000], "it waits only the rest of the throttle");
});

test("a stage change during a throttle wait goes at once", async () => {
  const sent: string[] = [];
  const notifier = createInstallNotifier({ clock: () => 0, pause: () => new Promise(() => {}), send: async (v: View) => { sent.push(v.stage); } });
  notifier.notify(view(1, "uploading"));
  await notifier.idle();
  notifier.notify(view(2, "uploading"));
  await new Promise(resolve => setImmediate(resolve));
  notifier.notify(view(3, "validating"));
  await notifier.idle();
  assert.deepEqual(sent, ["uploading", "validating"]);
});

test("a failed send never throws, later views still send, and isStale reports a newer view", async () => {
  const sent: number[] = [];
  const stale: boolean[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const notifier = createInstallNotifier({ clock: () => 0, pause: async () => {}, send: async (v: View, isStale: () => boolean) => {
    sent.push(v.seq);
    if (v.seq === 1) { await gate; stale.push(isStale()); throw new Error("offline"); }
  } });
  notifier.notify(view(1, "uploading"));
  notifier.notify(view(2, "validating"));
  release();
  await notifier.idle();
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(stale, [true]);
  notifier.notify(view(3, "installing"));
  await notifier.idle();
  assert.deepEqual(sent, [1, 2, 3]);
});
