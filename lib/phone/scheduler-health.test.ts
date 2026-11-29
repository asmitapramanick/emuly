import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../data/async-database.ts";
import { migrateHosted } from "../data/hosted-migrations.ts";
import { recordSchedulerRun, schedulerHealth, SCHEDULER_LATE_MS } from "./scheduler-health.ts";

test("scheduler health is late with no run, current after a run, and late again after 5 minutes", async () => {
  const database = createClient({ url: "file::memory:" });
  await migrateHosted(database);
  let now = 1_000_000;
  const clock = () => now;
  try {
    assert.equal((await schedulerHealth(database, "reconcile", clock)).late, true);
    await assert.rejects(recordSchedulerRun(database, "reconcile", async () => { throw new Error("fixture"); }, clock));
    const failed = await schedulerHealth(database, "reconcile", clock);
    assert.deepEqual([failed.late, failed.ok], [false, false]);
    await recordSchedulerRun(database, "reconcile", async () => {}, clock);
    assert.equal((await schedulerHealth(database, "reconcile", clock)).ok, true);
    now += SCHEDULER_LATE_MS + 1;
    assert.equal((await schedulerHealth(database, "reconcile", clock)).late, true);
  } finally { database.close(); }
});
