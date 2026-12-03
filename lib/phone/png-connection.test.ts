import { test } from "node:test";
import assert from "node:assert/strict";
import { pngConnection } from "../../components/phone/png-connection.ts";

function page(t: import("node:test").TestContext, stored: Record<string, string> = {}) {
  const asked: string[] = [];
  const g = globalThis as Record<string, unknown>;
  const saved = { fetch: g.fetch, sessionStorage: g.sessionStorage, location: g.location, WebSocket: g.WebSocket };
  t.after(() => Object.assign(g, saved));
  Object.assign(g, {
    sessionStorage: { getItem: (key: string) => stored[key] ?? null, setItem() {}, removeItem() {} },
    location: { href: "https://emuly.test/app/phones/p1" },
    fetch: async (url: string) => { asked.push(url); return Response.json({ ticket: "t" }); },
    WebSocket: class { onopen?: () => void; onerror?: () => void; onclose?: () => void; onmessage?: () => void;
      addEventListener() {} close() {} constructor() { setTimeout(() => this.onerror?.(), 0); } },
  });
  return asked;
}

test("the PNG preview asks no stream ticket while the video tries the direct port", async t => {
  const asked = page(t);
  await assert.rejects(pngConnection("p1", new AbortController().signal)());
  assert.deepEqual(asked, [], "no relay ticket: the page uses screen.png until direct fails");
});

test("after a direct failure the PNG preview asks a relay ticket with relay=1", async t => {
  const asked = page(t, { "emuly-direct-failed:p1": `blocked:${Date.now()}` });
  await assert.rejects(pngConnection("p1", new AbortController().signal)());
  assert.deepEqual(asked, ["/app/phones/p1/stream-ticket?relay=1"]);
});
