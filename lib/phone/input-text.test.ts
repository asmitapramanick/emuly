import { test } from "node:test";
import assert from "node:assert/strict";
import { inputTextArg } from "../../phone/runner/adb-protocol.mjs";
import { createTextRoute } from "../../phone/runner/routes.mjs";

test("POST /text escapes shell characters and refuses control characters, so text cannot run a command", async () => {
  assert.equal(inputTextArg("a b;c|d$(e)"), "a%sb\\;c\\|d\\$\\(e\\)");
  for (const text of ["hi\nreboot", "hi\rreboot", "a\tb", "a\u0000b", "a\u007fb", "a" + String.fromCharCode(0x2028) + "b"])
    assert.throws(() => inputTextArg(text), /control characters/, JSON.stringify(text));
  for (const text of ["", "x".repeat(501)]) assert.throws(() => inputTextArg(text), /bad text/);
  const calls: string[][] = [];
  const route = createTextRoute({ adb: async (args: string[]) => { calls.push(args); } });
  assert.deepEqual(await route({ text: "a b;c" }), { ok: true });
  assert.deepEqual(calls, [["shell", "input", "text", "a%sb\\;c"]]);
  await assert.rejects(route({ text: "hi\nreboot" }), (error: any) => error.status === 400 && /control characters/.test(error.message));
  assert.equal(calls.length, 1, "adb does not run for refused text");
});
