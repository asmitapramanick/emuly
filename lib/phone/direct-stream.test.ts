import { test } from "node:test";
import assert from "node:assert/strict";
import { directChunks, directStream, directStreamEnabled, ensureDirectPort, memoryPortMarks, PUBLIC_WAIT_MS, recheckDirectPort, setPortMarks, waitForDirectPort, warmDirectPort } from "./direct-stream.ts";
import { parseStreamTicket } from "./phone-response.ts";

// The shared marks live in the database in production. Tests use memory, fresh per file.
setPortMarks(memoryPortMarks());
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
  // relay=0 answers carry no relay ticket; then a valid direct part is required.
  assert.deepEqual(parseStreamTicket({ direct }), { direct });
  assert.throws(() => parseStreamTicket({}));
  assert.throws(() => parseStreamTicket({ direct: { url: "wss://evil.test", ticket: "a.b" } }));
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

test("a fast direct failure on a closed port reopens it; on a public port it is a real block", async t => {
  t.mock.method(console, "error", () => {});
  // Closed (a restart this server did not see): reopen it, and the next ticket needs no publish call.
  let publishes = 0;
  const publish = async () => { publishes++; return true; };
  assert.equal(await recheckDirectPort(1, "cs-r", { boot: "b", reopen: async () => "reopened", token }), "reopened");
  assert.equal(await ensureDirectPort(1, "cs-r", { boot: "b", publish, token }), true);
  assert.equal(publishes, 0);
  // Public: the port was fine, so the user's network blocks it. The caller saves the block.
  assert.equal(await recheckDirectPort(1, "cs-r2", { boot: "b", reopen: async () => "public", token }), "public");
  // GitHub fails or public ports are not allowed: "unknown", so the caller keeps the block visible.
  assert.equal(await recheckDirectPort(1, "cs-r3", { boot: "b", reopen: async () => { throw new Error("GitHub 502"); }, token }), "unknown");
  assert.equal(await recheckDirectPort(1, "cs-r4", { boot: "b", reopen: async () => "unavailable", token }), "unknown");
});

test("a recheck runs once per codespace boot in the limit window, so a looping or scripted report costs no GitHub calls", async () => {
  let calls = 0;
  // GitHub's answer never shows the port as public: without the limit this said "reopened" forever.
  const reopen = async () => { calls++; return "reopened" as const; };
  assert.equal(await recheckDirectPort(1, "cs-loop", { boot: "b1", reopen, token }), "reopened");
  for (let i = 0; i < 20; i++) assert.equal(await recheckDirectPort(1, "cs-loop", { boot: "b1", reopen, token }), "limited");
  assert.equal(calls, 1, "the repeats were refused before any GitHub call");
  // A new boot (Stop, then Wake) closes the port again, so it may be checked again.
  assert.equal(await recheckDirectPort(1, "cs-loop", { boot: "b2", reopen, token }), "reopened");
  assert.equal(calls, 2);
});

test("a recheck with no boot uses the cached boot, so the next ticket of that boot still hits the cache", async () => {
  let publishes = 0;
  const publish = async () => { publishes++; return true; };
  assert.equal(await ensureDirectPort(1, "cs-nb", { boot: "b", publish, token }), true);
  assert.equal(await recheckDirectPort(1, "cs-nb", { reopen: async () => "reopened", token }), "reopened");
  assert.equal(await ensureDirectPort(1, "cs-nb", { boot: "b", publish, token }), true);
  assert.equal(publishes, 1, "no second publish: the recheck kept boot b");
});

test("another server instance that saw the publish needs no GitHub call (shared marks)", async () => {
  const shared = memoryPortMarks();
  setPortMarks(shared);
  try {
    let publishes = 0;
    const publish = async () => { publishes++; return true; };
    // Instance A (the boot): publishes and marks boot b.
    assert.equal(await ensureDirectPort(1, "cs-shared", { boot: "b", publish, token }), true);
    // Instance B (the ticket route) has an empty map: simulate by clearing it.
    (globalThis as { __directPorts?: Map<string, unknown> }).__directPorts?.delete("cs-shared");
    assert.equal(await ensureDirectPort(1, "cs-shared", { boot: "b", publish, token }), true);
    assert.equal(publishes, 1);
    // A new boot is not marked, so it publishes.
    assert.equal(await ensureDirectPort(1, "cs-shared", { boot: "b2", publish, token }), true);
    assert.equal(publishes, 2);
  } finally { setPortMarks(memoryPortMarks()); }
});

test("a database error in the shared marks only costs a publish; it never fails the port or hides a block", async t => {
  const errors: unknown[] = [];
  t.mock.method(console, "error", (line: unknown) => { errors.push(line); });
  const broken = { known: async () => { throw new Error("db down"); }, mark: async () => { throw new Error("db down"); },
    claimRecheck: async () => { throw new Error("db down"); } };
  setPortMarks(broken);
  try {
    let publishes = 0;
    assert.equal(await ensureDirectPort(1, "cs-db", { boot: "b", publish: async () => { publishes++; return true; }, token }), true,
      "the port still opens: the marks are only a speed-up");
    assert.equal(publishes, 1);
    assert.equal(await recheckDirectPort(1, "cs-db", { boot: "b", reopen: async () => "reopened", token }), "limited",
      "no recheck without the limit, and no GitHub call");
    assert.ok(errors.length >= 3, "each database error is logged");
  } finally { setPortMarks(memoryPortMarks()); }
});

test("publish errors are logged without the message, then forgotten", async t => {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => { lines.push(line); });
  assert.equal(await ensureDirectPort(1, "cs-log", { boot: "b", publish: async () => { throw Object.assign(new Error("token ghs_secret"), { code: "E403" }); }, token }), false);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /where=direct_port_publish name=Error code=E403/);
  assert.ok(!lines[0].includes("ghs_secret"));
});

test("waitForDirectPort clears its timer when the port is ready first", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await ensureDirectPort(1, "cs-timer", { boot: "b", publish: async () => true, token });
  assert.equal(await waitForDirectPort(1, "cs-timer", "b", 60_000), true);
  // MockTimers would still hold a pending 60 s timer if it leaked; ticking past it must resolve nothing new.
  t.mock.timers.tick(60_000);
});

test("the port cache forgets the oldest codespaces past its limit", async () => {
  const map = () => (globalThis as { __directPorts?: Map<string, unknown> }).__directPorts!;
  for (let i = 0; i < 520; i++) await ensureDirectPort(1, `cs-many-${i}`, { boot: "b", publish: async () => true, token });
  assert.ok(map().size <= 500);
  assert.ok(!map().has("cs-many-0"));
  assert.ok(map().has("cs-many-519"));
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
  const stream = await directStream({ ...input, codespaceName: "phone-warm", boot: "boot-1" });
  assert.ok(stream, "the first viewer of this boot gets the direct path");
  assert.equal(published, 1, "its ticket made no second publish for the same boot, so it waited for no GitHub call");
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

test("two tabs failing at once: the second waits on the first check and saves no block", async () => {
  let release!: () => void;
  const reopen = () => new Promise<"reopened">(resolve => { release = () => resolve("reopened"); });
  const first = recheckDirectPort(1, "cs-two", { boot: "b", reopen, token });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await recheckDirectPort(1, "cs-two", { boot: "b", reopen, token }), "limited", "the route answers 204 and records nothing");
  release();
  assert.equal(await first, "reopened");
});
