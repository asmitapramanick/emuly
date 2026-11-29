import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdbReplay } from "../../phone/runner/adb-replay.mjs";
import { createKeyedAdb } from "../../phone/runner/routes.mjs";

test("a retry key replays only the same adb command, and file bytes are not kept", async () => {
  const replay = createAdbReplay();
  let runs = 0;
  const tap = async () => { runs++; return { exit_code: 0, stdout: `run ${runs}`, stderr: "" }; };
  assert.equal((await replay.run("k1", ["shell", "input", "tap", "1", "1"], tap)).stdout, "run 1");
  const again = await replay.run("k1", ["shell", "input", "tap", "1", "1"], tap);
  assert.deepEqual([again.stdout, again.replayed, runs], ["run 1", true, 1]);
  // The same key with another command runs that command.
  const other = await replay.run("k1", ["shell", "input", "tap", "9", "9"], tap);
  assert.deepEqual([other.stdout, other.replayed, runs], ["run 2", undefined, 2]);
  // A pull's bytes go back to callers of that call only; later the retry runs again.
  const pull = async () => ({ file: Buffer.alloc(1024), filename: "a.bin" });
  const sizeBefore = replay.size;
  assert.equal((await replay.run("k2", ["pull", "/sdcard/a.bin"], pull)).file.length, 1024);
  assert.equal(replay.size, sizeBefore, "no entry holds the file bytes");
});

test("a keyed /adb push with the same key and paths runs again for new bytes and replays the same bytes", async () => {
  const bytes = new Map([["/tmp/x/file0", "one"]]);
  const keyed = createKeyedAdb({ replay: createAdbReplay(), digest: async (path: string) => bytes.get(path)! });
  let runs = 0;
  const work = async () => ({ exit_code: 0, stdout: `run ${++runs}`, stderr: "" });
  const request = { args: ["push", "@file0", "/sdcard/a"], paths: ["/tmp/x/file0"] };
  assert.equal((await keyed("k", request, work)).stdout, "run 1");
  const same = await keyed("k", request, work);
  assert.deepEqual([same.stdout, same.replayed, runs], ["run 1", true, 1]);
  bytes.set("/tmp/x/file0", "two");
  const changed = await keyed("k", request, work);
  assert.deepEqual([changed.stdout, changed.replayed, runs], ["run 2", undefined, 2]);
  // No key: it always runs.
  assert.equal((await keyed(undefined, request, work)).stdout, "run 3");
});
