import assert from "node:assert/strict";
import { test } from "node:test";
import { meterBytes } from "./meter-bytes.ts";

const request = (length?: number) => new Request("https://emuly.test/v1/x", { method: "POST", headers: length === undefined ? {} : { "content-length": String(length) } });

test("a response with a content-length header is returned as it is, with both sizes counted", () => {
  const seen: number[][] = [];
  const original = new Response("hello", { headers: { "content-length": "5" } });
  assert.equal(meterBytes(request(12), original, (i, o) => seen.push([i, o])), original);
  assert.deepEqual(seen, [[12, 5]]);
});

test("a streamed body reaches the client unchanged, and its bytes are counted once at the end", async () => {
  const seen: number[][] = [];
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(3)); c.enqueue(new Uint8Array(4)); c.close(); } });
  const counted = meterBytes(request(), new Response(stream, { status: 201, headers: { "x-a": "1" } }), (i, o) => seen.push([i, o]));
  assert.equal(counted.status, 201);
  assert.equal(counted.headers.get("x-a"), "1");
  assert.equal((await counted.arrayBuffer()).byteLength, 7);
  assert.deepEqual(seen, [[0, 7]]);
});

test("a client that cancels still counts the bytes it got", async () => {
  const seen: number[][] = [];
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(5)); } });
  const reader = meterBytes(request(), new Response(stream), (i, o) => seen.push([i, o])).body!.getReader();
  await reader.read();
  await reader.cancel();
  assert.deepEqual(seen, [[0, 5]]);
});

test("no body counts zero out", () => {
  const seen: number[][] = [];
  meterBytes(request(8), new Response(null, { status: 204 }), (i, o) => seen.push([i, o]));
  assert.deepEqual(seen, [[8, 0]]);
});
