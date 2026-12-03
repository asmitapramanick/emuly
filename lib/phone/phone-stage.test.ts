import test from "node:test";
import assert from "node:assert/strict";
import { phoneStage, STOP_UNCONFIRMED, type PhoneFacts } from "./phone-stage.ts";

test("each stored state pair maps to one stage", () => {
  const cases: [PhoneFacts, string][] = [
    [{ state: "pending" }, "codespace_creating"],
    [{ state: "booting", state_detail: null }, "codespace_starting"],
    [{ state: "booting", state_detail: "Booting Android" }, "android_setup"],
    [{ state: "booting", state_detail: "Setup failed", setup_failed: 1 }, "failed"],
    [{ state: "running", android_state: "booting" }, "emulator_booting"],
    [{ state: "running", android_state: "idle" }, "emulator_booting"],
    [{ state: "running", android_state: "ready" }, "ready"],
    [{ state: "running", android_state: "failed" }, "failed"],
    [{ state: "stopping" }, "stopping"],
    [{ state: "stopped" }, "stopped"],
    [{ state: "error" }, "failed"],
    [{ state: "deleted" }, "failed"],
  ];
  for (const [facts, stage] of cases) assert.equal(phoneStage(facts), stage, JSON.stringify(facts));
});

test("a stop is stopping while Android saves, before the codespace state changes", () => {
  // phone-mutations.ts stopWith: android_state turns stopping while state is still running.
  assert.equal(phoneStage({ state: "running", android_state: "stopping" }), "stopping");
});

test("a failed stop is stop_failed, not a failed boot", () => {
  assert.equal(phoneStage({ state: "running", android_state: "failed", android_error: STOP_UNCONFIRMED }), "stop_failed");
  assert.equal(phoneStage({ state: "running", android_state: "failed", android_error: "Emulator crashed" }), "failed");
});

test("a keep is keeping in every state, because it never starts Android", () => {
  for (const state of ["stopped", "booting", "running", "stopping"]) {
    assert.equal(phoneStage({ state, android_state: "idle", keeping: 1 }), "keeping", state);
  }
});

test("a start never goes back from android_setup to codespace_starting", async () => {
  // The rows a start writes: phone-mutations.ts start, then phone-lifecycle.ts while GitHub starts it.
  const { START_PENDING_DETAIL } = await import("./phone-lifecycle.ts");
  const rows: PhoneFacts[] = [
    { state: "stopped" },
    { state: "booting", state_detail: START_PENDING_DETAIL },
    { state: "booting", state_detail: null },
    { state: "booting", state_detail: "Installing Android and starting the runner. The first setup takes several minutes." },
    { state: "running", android_state: "booting" },
    { state: "running", android_state: "ready" },
  ];
  const order = ["stopped", "codespace_starting", "android_setup", "emulator_booting", "ready"];
  const stages = rows.map(phoneStage);
  for (let i = 1; i < stages.length; i++) assert.ok(order.indexOf(stages[i]!) >= order.indexOf(stages[i - 1]!), stages.join(" -> "));
});
