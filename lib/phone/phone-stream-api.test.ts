import { test } from "node:test";
import assert from "node:assert/strict";
import { streamSessionUser } from "./stream-session-user.ts";
import { createPhoneStreamApi } from "./phone-stream-api.ts";
import { takeStreamTicket } from "./phone-stream-ticket.ts";

test("ticket issuance enforces session, origin, ownership and readiness without opening the runner", async () => {
  let identity: { id: number; sessionId: string } | null = null;
  let state = "running", android_state = "ready", opens = 0;
  const api = createPhoneStreamApi({ user: async () => identity,
    phone: (user, id) => user === 7 && id === "owned" ? { state, android_state } : undefined,
    open: async (user, id, session) => {
      assert.equal(user, 7); assert.equal(id, "owned"); assert.equal(session, "synthetic-hash"); opens++;
      throw new Error("revoked session or unavailable phone");
    } });
  const request = (origin = "https://phone.test") => new Request("https://phone.test/app/phones/owned/stream-ticket", {
    method: "POST", headers: { origin, cookie: "session=synthetic" } });
  assert.equal((await api(request(), "owned")).status, 401);
  identity = { id: 8, sessionId: "synthetic-hash" };
  assert.equal((await api(request(), "owned")).status, 404);
  identity.id = 7; state = "stopped";
  const stopped = await api(request(), "owned");
  assert.equal(stopped.status, 409);
  const stoppedBody = await stopped.json();
  assert.equal(stoppedBody.errorCode, "phone_stopped");
  assert.equal(stoppedBody.error, "phone_not_ready");
  assert.equal(stoppedBody.fix.path.endsWith("/start"), true);
  state = "running"; android_state = "booting";
  const booting = await api(request(), "owned");
  assert.equal(booting.status, 409);
  assert.equal((await booting.json()).error, "phone_not_ready");
  android_state = "ready";
  assert.equal((await api(request("https://evil.test"), "owned")).status, 403);
  const response = await api(request(), "owned");
  assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(opens, 0);
  const body = await response.json(); assert.deepEqual(Object.keys(body), ["ticket"]);
  const ticket = takeStreamTicket(body.ticket, "owned", "https://phone.test", "session=synthetic");
  await assert.rejects(ticket!.open(), /revoked session/); assert.equal(opens, 1);
});

test("the ticket, observation and direct steps start together, and a direct failure keeps the ticket", async () => {
  const started: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const step = async <T>(name: string, value: T) => { started.push(name); await gate; return value; };
  let directFails = false;
  const api = createPhoneStreamApi({ user: async () => ({ id: 7, sessionId: "synthetic-hash" }),
    phone: () => ({ state: "running", android_state: "ready", codespace_name: "cs" }),
    open: async () => { throw new Error("not used"); },
    issue: () => step("issue", "t1"),
    observation: () => step("observation", "a1"),
    direct: async () => { await step("direct", null); if (directFails) throw new Error("port not public"); return { url: "wss://cs-8791", ticket: "d1" }; } });
  const request = () => new Request("https://phone.test/app/phones/owned/stream-ticket", { method: "POST", headers: { origin: "https://phone.test" } });

  const pending = api(request(), "owned");
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started.sort(), ["direct", "issue", "observation"], "all three steps started before any finished");
  release();
  assert.deepEqual(await (await pending).json(), { ticket: "t1", attemptId: "a1", direct: { url: "wss://cs-8791", ticket: "d1" } });

  directFails = true;
  const fallback = await api(request(), "owned");
  assert.equal(fallback.status, 200);
  assert.deepEqual(await fallback.json(), { ticket: "t1", attemptId: "a1" }, "the browser falls back to the Vercel ticket");
});

test("the stream-ticket route reads the session once for the user and the session", async () => {
  let reads = 0;
  const user = streamSessionUser(async () => { reads += 1; return { userId: 7, id: "s1" }; });
  assert.deepEqual(await user(), { id: 7, sessionId: "s1" });
  assert.equal(reads, 1);
  assert.equal(await streamSessionUser(async () => null)(), null, "no session, no user");
});

test("relay=0 skips the relay ticket when a direct ticket comes, and still issues it when direct fails", async () => {
  let issued = 0, directFails = false;
  const api = createPhoneStreamApi({ user: async () => ({ id: 7, sessionId: "synthetic-hash" }),
    phone: () => ({ state: "running", android_state: "ready", codespace_name: "cs" }),
    open: async () => { throw new Error("not used"); },
    issue: async () => { issued++; return "t1"; },
    observation: async () => "a1",
    direct: async () => { if (directFails) throw new Error("port not public"); return { url: "wss://cs-8791", ticket: "d1" }; } });
  const request = (query: string) => new Request(`https://phone.test/app/phones/owned/stream-ticket${query}`, { method: "POST", headers: { origin: "https://phone.test" } });
  assert.deepEqual(await (await api(request("?relay=0"), "owned")).json(), { attemptId: "a1", direct: { url: "wss://cs-8791", ticket: "d1" } });
  assert.equal(issued, 0, "no Turso ticket while the page tries direct");
  directFails = true;
  assert.deepEqual(await (await api(request("?relay=0"), "owned")).json(), { ticket: "t1", attemptId: "a1" }, "no direct ticket: the relay ticket comes anyway");
  assert.equal(issued, 1);
  directFails = false;
  assert.equal((await (await api(request(""), "owned")).json()).ticket, "t1", "an old page without relay= still gets the relay ticket");
  assert.equal(issued, 2);
});
