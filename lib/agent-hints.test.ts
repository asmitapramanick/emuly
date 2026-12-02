import { test } from "node:test";
import assert from "node:assert/strict";
import { createHintBox, HINTS } from "./agent-hints.ts";

const base = "https://emuly.test";
const key = { authorization: "Bearer emk_test" };
const req = (method: string, path: string, headers: Record<string, string> = key) => new Request(base + path, { method, headers });
const png = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
const json = (body: unknown) => Response.json(body);

test("an /adb PNG gets hint headers, and the next JSON reply gets the hint once", async () => {
  const box = createHintBox();
  const shot = await box.apply(png(), req("POST", "/v1/phones/p1/adb"));
  assert.equal(shot.headers.get("x-emuly-hint"), "use_screenshot_route");
  assert.equal(shot.headers.get("x-emuly-hint-message"), HINTS.use_screenshot_route);
  assert.equal((await shot.arrayBuffer()).byteLength, 4);

  const tap = await box.apply(json({ ok: true }), req("POST", "/v1/phones/p1/tap"));
  assert.deepEqual(await tap.json(), { ok: true, hints: [{ code: "use_screenshot_route", message: HINTS.use_screenshot_route }] });

  const again = await box.apply(json({ ok: true }), req("POST", "/v1/phones/p1/tap"));
  assert.deepEqual(await again.json(), { ok: true });
});

test("the JSON hint is sent at most once per 10 minutes", async () => {
  let now = 0;
  const box = createHintBox(() => now);
  const cycle = async () => {
    await box.apply(png(), req("POST", "/v1/phones/p1/adb"));
    return (await (await box.apply(json({}), req("GET", "/v1/phones/p1"))).json()) as { hints?: unknown };
  };
  assert.ok((await cycle()).hints);
  now += 60_000;
  assert.equal((await cycle()).hints, undefined);
  now += 10 * 60_000;
  assert.ok((await cycle()).hints);
});

test("no hints for sessions, other keys, hints off, or the screenshot route", async () => {
  const box = createHintBox();
  const session = await box.apply(png(), req("POST", "/v1/phones/p1/adb", { cookie: "emuly_session=x" }));
  assert.equal(session.headers.get("x-emuly-hint"), null);
  const off = await box.apply(png(), req("POST", "/v1/phones/p1/adb", { ...key, "x-emuly-hints": "off" }));
  assert.equal(off.headers.get("x-emuly-hint"), null);
  const route = await box.apply(png(), req("GET", "/v1/phones/p1/screenshot"));
  assert.equal(route.headers.get("x-emuly-hint"), null);

  await box.apply(png(), req("POST", "/v1/phones/p1/adb"));
  const other = await box.apply(json({}), req("GET", "/v1/phones", { authorization: "Bearer emk_other" }));
  assert.deepEqual(await other.json(), {});
});

test("status, arrays and existing hints stay as they are", async () => {
  const box = createHintBox();
  await box.apply(png(), req("POST", "/v1/phones/p1/adb"));
  const list = await box.apply(json([1]), req("GET", "/v1/phones"));
  assert.deepEqual(await list.json(), [1]);
  const error = await box.apply(Response.json({ error: "x" }, { status: 409 }), req("POST", "/v1/phones/p1/tap"));
  assert.equal(error.status, 409);
  assert.deepEqual(await error.json(), { error: "x", hints: [{ code: "use_screenshot_route", message: HINTS.use_screenshot_route }] });
});
