import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, type Env } from "../../workers/edge/src/index.ts";
import { adbSuccessReply } from "./replies.ts";
import { directPhoneKey } from "./phone-key.ts";
import { createNonceStore, verifyCommandTicket } from "../../phone/runner/direct-ticket.mjs";
import { createHash } from "node:crypto";

const SECRET = "s".repeat(40);
const KEY = `emuly_key_${"a".repeat(43)}`;
const env: Env = { ORIGIN: "https://emuly.test", BASE_URL: "https://emuly.test", SKILL_VERSION: "0123456789ab", EMULY_DIRECT_SECRET: SECRET,
  TURSO_URL: "https://db.turso.test", TURSO_READ_TOKEN: "t" };
const row = (codespace: string | null) => ({ results: [{ type: "ok", response: { result: { cols: [{ name: "key_id" }, { name: "user_id" }, { name: "expires_at" }, { name: "codespace_name" }],
  rows: [[{ value: "3" }, { value: "7" }, { value: "2099-01-01T00:00:00.000Z" }, { value: codespace }]] } } }, { type: "ok" }] });

/** Runs one Worker call with a fake network. runner: the reply of port 8791, or undefined for no runner. */
async function run(request: Request, { codespace = "phone-a", runner }: { codespace?: string | null; runner?: (req: Request) => Response | Promise<Response> } = {}) {
  const seen: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    seen.push(`${req.method} ${url.host}${url.pathname}${url.search}`);
    if (url.host === "db.turso.test") return Response.json(row(codespace));
    if (url.host === "emuly.test") return Response.json({ from: "origin", body: req.method === "POST" ? await req.text() : null });
    if (runner) return runner(req);
    return new Response("<html>sign in</html>", { status: 302 });
  }) as typeof fetch;
  try { return { response: await handle(request, env), seen }; } finally { globalThis.fetch = original; }
}
const adb = (id: string, args: unknown, headers: Record<string, string> = {}) => new Request(`https://edge.test/v1/phones/${id}/adb`, { method: "POST",
  headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", ...headers }, body: JSON.stringify({ args }) });
const runnerJson = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", "x-emuly-edge": "runner" } });

test("other routes, cookies and browser Origins go to Emuly unchanged", async () => {
  const list = await run(new Request("https://edge.test/v1/phones", { headers: { authorization: `Bearer ${KEY}` } }));
  assert.deepEqual(list.seen, ["GET emuly.test/v1/phones"]);
  const cookie = await run(new Request("https://edge.test/v1/phones/p1/ui", { headers: { cookie: "emuly_session=x" } }));
  assert.deepEqual(cookie.seen, ["GET emuly.test/v1/phones/p1/ui"]);
  const origin = await run(adb("p1", ["shell", "echo", "x"], { origin: "https://evil.test" }));
  assert.equal((await origin.response.json()).from, "origin");
});

test("adb at the edge: a signed one-use ticket to port 8791, and the same reply bytes as Emuly", async () => {
  const reply = { exit_code: 0, stdout: "hi\n", stderr: "" };
  let ticketOk = false;
  const { response, seen } = await run(adb("p2", ["shell", "echo", "hi"], { "idempotency-key": "k1" }), { runner: async req => {
    const body = await req.text();
    const ticket = req.headers.get("authorization")!.replace("Emuly-Command ", "");
    const check = verifyCommandTicket(directPhoneKey("phone-a", SECRET), ticket, { codespace: "phone-a", method: "POST", path: "/adb",
      bodySha256: createHash("sha256").update(body).digest("hex"), nonces: createNonceStore() });
    ticketOk = check.ok && check.payload.keyId === 3 && check.payload.idem === "k1" && JSON.parse(body).timeout_s === 30;
    return runnerJson(reply);
  } });
  assert.ok(ticketOk);
  assert.deepEqual(seen, ["POST db.turso.test/v2/pipeline", "POST phone-a-8791.app.github.dev/adb"]);
  assert.equal(response.headers.get("x-emuly-edge"), "1");
  const vercel = (await adbSuccessReply(runnerJson(reply), { binary: false, download: false })).reply;
  assert.equal(await response.text(), await vercel.text());
});

test("a codespace name that is not a name never becomes a host: Emuly serves the call", async () => {
  const { seen } = await run(adb("p3", ["shell", "echo", "x"]), { codespace: "evil.example.com/x" });
  assert.deepEqual(seen, ["POST db.turso.test/v2/pipeline", "POST emuly.test/v1/phones/p3/adb"]);
  const stopped = await run(adb("p3b", ["shell", "echo", "x"]), { codespace: null });
  assert.equal(stopped.seen.at(-1), "POST emuly.test/v1/phones/p3b/adb");
});

test("fallback: no runner on 8791 (stopped or private), adb not started, or a failed read; Emuly gets the same body", async () => {
  const closed = await run(adb("p4", ["shell", "echo", "x"]));
  assert.equal(closed.seen.at(-1), "POST emuly.test/v1/phones/p4/adb");
  assert.deepEqual(JSON.parse((await closed.response.json()).body), { args: ["shell", "echo", "x"] });
  // The phone stays with Emuly for 30 s: no second try of the codespace.
  const again = await run(adb("p4", ["shell", "echo", "x"]));
  assert.deepEqual(again.seen, ["POST emuly.test/v1/phones/p4/adb"]);
  const busy = await run(adb("p5", ["shell", "echo", "x"]), { runner: () => runnerJson({ error: "busy", ran: false }, 409) });
  assert.equal(busy.seen.at(-1), "POST emuly.test/v1/phones/p5/adb");
  const ui = await run(new Request("https://edge.test/v1/phones/p6/ui", { headers: { authorization: `Bearer ${KEY}` } }),
    { runner: () => runnerJson({ errorCode: "ui_unavailable" }, 503) });
  assert.equal(ui.seen.at(-1), "GET emuly.test/v1/phones/p6/ui");
});

test("an adb failure after the command started is answered at the edge, as Emuly answers it", async () => {
  const { response, seen } = await run(adb("p7", ["shell", "sleep", "9"]), { runner: () => runnerJson({ error: "adb timed out", ran: true }, 504) });
  assert.equal(seen.length, 2);
  assert.equal(response.status, 504);
  const body = await response.json();
  assert.equal(body.error, "adb_timeout");
  assert.equal(body.ran, true);
});

test("ui and screenshot at the edge", async () => {
  const ui = await run(new Request("https://edge.test/v1/phones/p8/ui?all=1", { headers: { authorization: `Bearer ${KEY}` } }),
    { runner: () => runnerJson({ nodes: [] }) });
  assert.equal(ui.seen.at(-1), "GET phone-a-8791.app.github.dev/ui?all=1");
  assert.equal(await ui.response.text(), JSON.stringify({ nodes: [] }));
  const shot = await run(new Request("https://edge.test/v1/phones/p9/screenshot?scale=0.5", { headers: { authorization: `Bearer ${KEY}` } }),
    { runner: () => new Response(new Uint8Array([137, 80]), { headers: { "content-type": "image/png", "x-emuly-edge": "runner", "x-screenshot-scale": "0.5" } }) });
  assert.equal(shot.seen.at(-1), "GET phone-a-8791.app.github.dev/screenshot?scale=0.5");
  assert.equal(shot.response.headers.get("x-screenshot-scale"), "0.5");
  assert.equal(shot.response.headers.get("content-type"), "image/png");
});
