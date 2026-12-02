import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeActivity, encodeActivity } from "./codespace-tunnel.ts";

test("the keep-alive request has the client id and one activity, as gh sends it", () => {
  // field 1 "emuly", field 2 "keepAlive"
  assert.deepEqual(encodeActivity("keepAlive"), Buffer.concat([Buffer.from([0x0a, 5]), Buffer.from("emuly"), Buffer.from([0x12, 9]), Buffer.from("keepAlive")]));
});

test("the keep-alive reply reads Result and Message", () => {
  assert.deepEqual(decodeActivity(Buffer.from([0x08, 1])), { ok: true, message: "" });
  assert.deepEqual(decodeActivity(Buffer.concat([Buffer.from([0x08, 0, 0x12, 2]), Buffer.from("no")])), { ok: false, message: "no" });
  assert.deepEqual(decodeActivity(Buffer.alloc(0)), { ok: false, message: "" });
});
