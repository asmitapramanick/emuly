import { test } from "node:test";
import assert from "node:assert/strict";
import { directChunks, directStream, directStreamEnabled, ensureDirectPort, PUBLIC_WAIT_MS, recheckDirectPort, warmDirectPort } from "./direct-stream.ts";
import { parseStreamTicket } from "./phone-response.ts";

const input = { userId: 7, phoneId: "ph", codespaceName: "phone-a", sessionId: "s", quality: "auto", origin: "https://emuly.xyz" };
function env(t: { after: (fn: () => void) => void }, values: Record<string, string | undefined>) {
  const old = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) value === undefined ? delete process.env[key] : process.env[key] = value;
  t.after(() => { for (const [key, value] of Object.entries(old)) value === undefined ? delete process.env[key] : process.env[key] = value; });
}

test("the flag is off by default, and needs the secret", t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: undefined });
  assert.equal(directStreamEnabled(7), false);
  assert.equal(directStreamEnabled(7, "all"), true);
  assert.equal(directStreamEnabled(7, "3, 7"), true);
  assert.equal(directStreamEnabled(8, "3,7"), false);
  env(t, { EMULY_DIRECT_SECRET: undefined });
  assert.equal(directStreamEnabled(7, "all"), false);
});

const token = async () => "token";
// ensureDirectPort keeps the pending publish per codespace, so a direct call right after it shares that publish.
const publishes = (codespaceName: string, publish: () => Promise<boolean>) => ensureDirectPort(7, codespaceName, { publish, token });
let released: (() => void)[] = [];
const slow = () => new Promise<boolean>(resolve => { released.push(() => resolve(false)); });
const chunkInput = (codespaceName: string) => ({ userId: 7, phoneId: "ph", codespaceName, operationId: "op", origin: "https://emuly.xyz" });

test("a public port gives a direct URL and a ticket that the browser parser accepts", async t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "all" });
  await publishes("phone-a", async () => true);
  const direct = await directStream(input);
  assert.equal(direct?.url, "wss://phone-a-8791.app.github.dev");
  assert.deepEqual(parseStreamTicket({ ticket: "abc", direct }).direct, direct);
});

test("no public port, or a slow one, gives no direct stream ticket", async t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "all" });
  void publishes("cs-stream-false", async () => false);
  assert.equal(await directStream({ ...input, codespaceName: "cs-stream-false" }), undefined);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { released.forEach(release => release()); released = []; });
  void publishes("cs-stream-slow", slow);
  const pending = directStream({ ...input, codespaceName: "cs-stream-slow" });
  t.mock.timers.tick(PUBLIC_WAIT_MS);
  assert.equal(await pending, undefined);
});

test("upload chunks: a public port gives an https URL; no public port, or a slow one, sends chunks through Vercel", async t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "all" });
  await publishes("cs-chunk-ok", async () => true);
  const direct = await directChunks(chunkInput("cs-chunk-ok"));
  assert.equal(direct?.url, "https://cs-chunk-ok-8791.app.github.dev");
  assert.equal(typeof direct?.ticket, "string");
  void publishes("cs-chunk-false", async () => false);
  assert.equal(await directChunks(chunkInput("cs-chunk-false")), undefined);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => { released.forEach(release => release()); released = []; });
  void publishes("cs-chunk-slow", slow);
  const pending = directChunks(chunkInput("cs-chunk-slow"));
  t.mock.timers.tick(PUBLIC_WAIT_MS);
  assert.equal(await pending, undefined);
});

test("the port call runs once per codespace boot, and a failure is tried again", async () => {
  let calls = 0;
  const publish = async () => { calls++; return calls > 1; };
  const ensure = (boot?: string) => ensureDirectPort(1, "cs-x", { boot, publish, token });
  assert.equal(await ensure("boot-1"), false);
  await new Promise(r => setImmediate(r));
  assert.equal(await ensure("boot-1"), true);
  assert.equal(await ensure("boot-1"), true);
  assert.equal(await ensure(), true, "a caller with no boot uses the entry as it is");
  assert.equal(calls, 2);
  // GitHub drops the public setting when the codespace stops. A new boot makes the port public again.
  assert.equal(await ensure("boot-2"), true);
  assert.equal(calls, 3);
});

test("a fast direct failure on a closed port reopens it; on a public port it is a real block", async () => {
  // Closed (a restart this server did not see): reopen it, and the next ticket needs no publish call.
  let publishes = 0;
  const publish = async () => { publishes++; return true; };
  assert.equal(await recheckDirectPort(1, "cs-r", { boot: "b", reopen: async () => "reopened", token }), "reopened");
  assert.equal(await ensureDirectPort(1, "cs-r", { boot: "b", publish, token }), true);
  assert.equal(publishes, 0);
  // Public: the port was fine, so the user's network blocks it. The caller saves the block.
  assert.equal(await recheckDirectPort(1, "cs-r", { reopen: async () => "public", token }), "public");
  // GitHub fails or public ports are not allowed: "unknown", so the caller keeps the block visible.
  assert.equal(await recheckDirectPort(1, "cs-r", { reopen: async () => { throw new Error("GitHub 502"); }, token }), "unknown");
  assert.equal(await recheckDirectPort(1, "cs-r", { reopen: async () => "unavailable", token }), "unknown");
});

test("the browser parser drops a direct part that points elsewhere", () => {
  for (const url of ["wss://evil.example", "ws://phone-a-8791.app.github.dev", "wss://phone-a-8790.app.github.dev", "wss://x.app.github.dev.evil.com"]) {
    assert.equal(parseStreamTicket({ ticket: "abc", direct: { url, ticket: "a.b" } }).direct, undefined, url);
  }
  assert.equal(parseStreamTicket({ ticket: "abc", direct: { url: "wss://phone-a-8791.app.github.dev", ticket: "a.b.c" } }).direct, undefined);
});

// Wake delay (1 Dec 2026): GitHub's tunnel held requests ~4.5 s after the first publish of a boot, so the
// first direct socket after each Wake failed. The boot now publishes and warms the port before any viewer.
test("warm-up: the boot publishes the port and sends one ticketless request; the first ticket of that boot then needs no publish", async t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "all" });
  let published = 0;
  const publish = async () => { published++; return true; };
  const sent: { url: string; method?: string }[] = [];
  const request = (async (url: string, init?: RequestInit) => { sent.push({ url, method: init?.method }); return new Response(null, { status: 404 }); }) as typeof fetch;
  const ok = await warmDirectPort(7, "phone-warm", "boot-1", { request, ensure: (userId, cs, options) => ensureDirectPort(userId, cs, { ...options, publish, token }) });
  assert.equal(ok, true);
  assert.equal(published, 1);
  assert.deepEqual(sent, [{ url: "https://phone-warm-8791.app.github.dev/warm", method: "HEAD" }]);
  assert.ok(!sent[0].url.includes("ticket"), "the warm-up never carries a ticket or secret");
  const started = Date.now();
  const stream = await directStream({ ...input, codespaceName: "phone-warm", boot: "boot-1" });
  assert.ok(stream, "the first viewer of this boot gets the direct path");
  assert.ok(Date.now() - started < 100, "and its ticket waits for no GitHub call");
  assert.equal(published, 1, "no second publish for the same boot");
});

test("warm-up: nothing happens with the flag off, and a failed publish sends no request", async t => {
  const sent: string[] = [];
  const request = (async (url: string) => { sent.push(url); return new Response(null); }) as typeof fetch;
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "off" });
  let ensured = 0;
  assert.equal(await warmDirectPort(7, "phone-off", "b", { request, ensure: async () => { ensured++; return true; } }), false);
  assert.equal(ensured, 0);
  env(t, { EMULY_DIRECT_STREAM: "all" });
  assert.equal(await warmDirectPort(7, "phone-off", "b", { request, ensure: async () => false }), false);
  assert.deepEqual(sent, []);
});

test("warm-up: a tunnel error is ignored, because the port is already public", async t => {
  env(t, { EMULY_DIRECT_SECRET: "s".repeat(40), EMULY_DIRECT_STREAM: "all" });
  const request = (async () => { throw new TypeError("fetch failed"); }) as typeof fetch;
  assert.equal(await warmDirectPort(7, "phone-err", "b", { request, ensure: async () => true }), true);
});
