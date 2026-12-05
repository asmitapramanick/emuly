import { test } from "node:test";
import assert from "node:assert/strict";
import { createHintBox, HINTS, noteAdbArgs } from "./agent-hints.ts";

const base = "https://emuly.test";
const key = { authorization: "Bearer emk_test" };
const req = (method: string, path: string, headers: Record<string, string> = key) => new Request(base + path, { method, headers });
const png = () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
const json = (body: unknown) => Response.json(body);

test("an /adb PNG gets hint headers, and the next JSON reply gets the hint once", async () => {
  const box = createHintBox();
  const shot = await box.begin(req("POST", "/v1/phones/p1/adb"))(png());
  assert.equal(shot.headers.get("x-emuly-hint"), "use_screenshot_route");
  assert.equal(shot.headers.get("x-emuly-hint-message"), HINTS.use_screenshot_route);
  assert.equal((await shot.arrayBuffer()).byteLength, 4);

  const tap = await box.begin(req("POST", "/v1/phones/p1/tap"))(json({ ok: true }));
  assert.deepEqual(await tap.json(), { ok: true, hints: [{ code: "use_screenshot_route", message: HINTS.use_screenshot_route }] });

  const again = await box.begin(req("POST", "/v1/phones/p1/tap"))(json({ ok: true }));
  assert.deepEqual(await again.json(), { ok: true });
});

test("the JSON hint is sent at most once per 10 minutes", async () => {
  let now = 0;
  const box = createHintBox(() => now);
  const cycle = async () => {
    await box.begin(req("POST", "/v1/phones/p1/adb"))(png());
    return (await (await box.begin(req("GET", "/v1/phones/p1"))(json({}))).json()) as { hints?: unknown };
  };
  assert.ok((await cycle()).hints);
  now += 60_000;
  assert.equal((await cycle()).hints, undefined);
  now += 10 * 60_000;
  assert.ok((await cycle()).hints);
});

test("no hints for sessions, other keys, hints off, or the screenshot route", async () => {
  const box = createHintBox();
  const session = await box.begin(req("POST", "/v1/phones/p1/adb", { cookie: "emuly_session=x" }))(png());
  assert.equal(session.headers.get("x-emuly-hint"), null);
  const off = await box.begin(req("POST", "/v1/phones/p1/adb", { ...key, "x-emuly-hints": "off" }))(png());
  assert.equal(off.headers.get("x-emuly-hint"), null);
  const route = await box.begin(req("GET", "/v1/phones/p1/screenshot"))(png());
  assert.equal(route.headers.get("x-emuly-hint"), null);

  await box.begin(req("POST", "/v1/phones/p1/adb"))(png());
  const other = await box.begin(req("GET", "/v1/phones", { authorization: "Bearer emk_other" }))(json({}));
  assert.deepEqual(await other.json(), {});
});

test("status, arrays and existing hints stay as they are", async () => {
  const box = createHintBox();
  await box.begin(req("POST", "/v1/phones/p1/adb"))(png());
  const list = await box.begin(req("GET", "/v1/phones"))(json([1]));
  assert.deepEqual(await list.json(), [1]);
  const error = await box.begin(req("POST", "/v1/phones/p1/tap"))(Response.json({ error: "x" }, { status: 409 }));
  assert.equal(error.status, 409);
  assert.deepEqual(await error.json(), { error: "x", hints: [{ code: "use_screenshot_route", message: HINTS.use_screenshot_route }] });
});

const tapReq = (args: string[], headers: Record<string, string> = key) => new Request(base + "/v1/phones/p1/adb",
  { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ args }) });

test("an /adb tap gets the tap hint in the same reply, once per 10 minutes", async () => {
  let now = 0;
  const box = createHintBox(() => now);
  const tap = async (args: string[]) => (await (await box.begin(tapReq(args))(json({ exit_code: 0 }))).json()) as { hints?: unknown };
  assert.deepEqual((await tap(["shell", "input", "tap", "540", "1200"])).hints,
    [{ code: "tap_by_element", message: HINTS.tap_by_element }]);
  assert.equal((await tap(["shell", "input tap 540 1200"])).hints, undefined);
  now += 10 * 60_000;
  assert.ok((await tap(["shell", "input tap 540 1200"])).hints);
});

test("no tap hint for other adb input, failed taps or hints off", async () => {
  const box = createHintBox();
  const swipe = await box.begin(tapReq(["shell", "input swipe 1 2 3 4"]))(json({}));
  assert.deepEqual(await swipe.json(), {});
  const failed = await box.begin(tapReq(["shell", "input tap 1 2"]))(Response.json({ error: "x" }, { status: 502 }));
  assert.deepEqual(await failed.json(), { error: "x" });
  const off = await box.begin(tapReq(["shell", "input tap 1 2"], { ...key, "x-emuly-hints": "off" }))(json({}));
  assert.deepEqual(await off.json(), {});
});

test("an /adb am start or monkey launch gets the apps/open hint, failed or not", async () => {
  const box = createHintBox();
  const start = await box.begin(tapReq(["shell", "am start -n com.app/.Main"]))(json({ exit_code: 1 }));
  assert.deepEqual((await start.json() as { hints?: unknown }).hints, [{ code: "use_apps_open", message: HINTS.use_apps_open }]);
  const box2 = createHintBox();
  const monkey = await box2.begin(tapReq(["shell", "monkey", "-p", "com.app", "1"]))(Response.json({ error: "x" }, { status: 502 }));
  assert.deepEqual(await monkey.json(), { error: "x", hints: [{ code: "use_apps_open", message: HINTS.use_apps_open }] });
  const other = await createHintBox().begin(tapReq(["shell", "am force-stop com.app"]))(json({}));
  assert.deepEqual(await other.json(), {});
});

test("/adb install gets the app-installs hint; base64 always and binary or oversized cat get the pull hint", async () => {
  const hintOf = async (args: string[], response: Response) =>
    ((await (await createHintBox().begin(tapReq(args))(response)).json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  assert.equal(await hintOf(["install", "@file0"], json({ exit_code: 0 })), "use_app_installs");
  assert.equal(await hintOf(["shell", "base64 /sdcard/a.png"], json({ stdout: "iVBO" })), "use_pull");
  assert.equal(await hintOf(["shell", "cat", "/sdcard/a.png"], Response.json({ stdout: "x" }, { headers: { "x-emuly-output": "binary" } })), "use_pull");
  assert.equal(await hintOf(["shell", "sleep 1; am start -n com.app/.Main"], json({})), "use_apps_open");
  assert.equal(await hintOf(["shell", "am start-service -n com.app/.Sync"], json({})), undefined, "a service start is not an app launch");
  assert.equal(await hintOf(["shell", "cat /sdcard/big"], Response.json({ error: "x" }, { status: 413 })), "use_pull");
  assert.equal(await hintOf(["shell", "cat /sdcard/a.txt"], json({ stdout: "hello" })), undefined);
  assert.equal(await hintOf(["shell", "pm install /data/local/tmp/a.apk"], json({})), undefined);
});

test("/adb nc or cmd connectivity gets the links hint", async () => {
  const hintOf = async (args: string[]) =>
    ((await (await createHintBox().begin(tapReq(args))(json({ exit_code: 1 }))).json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  assert.equal(await hintOf(["shell", "nc -z 10.0.2.2 3000"]), "use_links");
  assert.equal(await hintOf(["shell", "echo hi | toybox nc 10.0.2.2 3000"]), "use_links");
  assert.equal(await hintOf(["shell", "cmd", "connectivity", "airplane-mode"]), "use_links");
  assert.equal(await hintOf(["shell", "ls /sdcard/sync"]), undefined);
});

test("a large JSON reply with no content-length is not read in full, and the hint waits for the next reply", async () => {
  const box = createHintBox();
  await box.begin(req("POST", "/v1/phones/p1/adb"))(png());
  const chunk = new TextEncoder().encode(`{"stdout":"${"x".repeat(32 * 1024)}`);
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) { pulled += 1; if (pulled > 160) controller.close(); else controller.enqueue(pulled === 1 ? chunk : new TextEncoder().encode("x".repeat(32 * 1024))); },
  });
  const big = new Response(stream, { headers: { "content-type": "application/json" } });
  const out = await box.begin(req("POST", "/v1/phones/p1/adb"))(big);
  assert.ok(pulled < 20, `read stopped early (${pulled} chunks)`);
  assert.equal(out.headers.get("content-type"), "application/json");
  const next = await box.begin(req("GET", "/v1/phones/p1"))(json({}));
  assert.ok(((await next.json()) as { hints?: unknown[] }).hints?.length, "the owed hint goes out on the next small reply");
});

test("shellCommands splits outside quotes and opens sh -c", async () => {
  const { shellCommands } = await import("./agent-hints.ts");
  assert.deepEqual(shellCommands(["shell", "echo 'x;am start' && ls | wc"]), ["echo 'x;am start'", "ls", "wc"]);
  assert.deepEqual(shellCommands(["shell", "sh -c \"sleep 1; am start -n a/.B\""]), ["sleep 1", "am start -n a/.B"]);
  assert.deepEqual(shellCommands(["shell", "echo a\\;b"]), ["echo a\\;b"]);
});

test("a 401 gets no hint and adds no caller", async () => {
  const box = createHintBox();
  const denied = await box.begin(req("POST", "/v1/phones/p1/adb"))(new Response(new Uint8Array([1]), { status: 401, headers: { "content-type": "image/png" } }));
  assert.equal(denied.headers.get("x-emuly-hint"), null);
  assert.deepEqual(await (await box.begin(req("GET", "/v1/phones/p1"))(json({}))).json(), {});
});

test("a multipart /adb install gets the app-installs hint once the route notes its args", async () => {
  const form = new FormData();
  form.set("args", JSON.stringify(["install", "@file0"]));
  form.set("file0", new Blob([new Uint8Array(8)]), "a.apk");
  const request = new Request(base + "/v1/phones/p1/adb", { method: "POST", headers: key, body: form });
  const finish = createHintBox().begin(request);
  noteAdbArgs(request, ["install", "@file0"]); // what the adb route does after it reads the form
  const reply = await finish(json({ exit_code: 0 }));
  assert.deepEqual((await reply.json() as { hints?: { code: string }[] }).hints?.map(h => h.code), ["use_app_installs"]);
});

test("emuly install itself gets no app-installs hint", async () => {
  const reply = await createHintBox().begin(tapReq(["install", "@file0"], { ...key, "x-emuly-client": "cli/abcdef0" }))(json({ exit_code: 0 }));
  assert.equal((await reply.json() as { hints?: unknown[] }).hints, undefined);
});

test("a second chunked APK upload within 10 minutes gets the build-loop hint; later chunks and failures do not count", async () => {
  let now = 0;
  const box = createHintBox(() => now);
  const chunk = (op: string, offset: number, response = json({ stage: "uploading" })) => box.begin(new Request(`${base}/v1/phones/p1/app-installs/${op}/content`,
    { method: "PUT", headers: { ...key, "x-upload-offset": String(offset) } }))(response);
  const hintOf = async (response: Response) => ((await response.json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  assert.equal(await hintOf(await chunk("a", 0)), undefined);
  assert.equal(await hintOf(await chunk("a", 4_194_304)), undefined, "a later chunk of the same upload does not count");
  assert.equal(await hintOf(await chunk("b", 0, Response.json({ error: "x" }, { status: 409 }))), undefined, "a refused chunk does not count");
  now += 60_000;
  assert.equal(await hintOf(await chunk("c", 0)), "use_dev_loop");
  now += 11 * 60_000;
  assert.equal(await hintOf(await chunk("d", 0)), undefined, "the first upload is too old, so this is not a loop yet");
});

test("direct uploads (POST app-installs?direct=1) count for the build-loop hint; their relay fallback does not count again", async () => {
  let now = 0;
  const box = createHintBox(() => now);
  const create = () => box.begin(new Request(`${base}/v1/phones/p1/app-installs?direct=1`, { method: "POST", headers: key }))(json({ stage: "uploading" }));
  const relay = () => box.begin(new Request(`${base}/v1/phones/p1/app-installs/a/content`, { method: "PUT", headers: { ...key, "x-upload-offset": "0" } }))(json({ stage: "uploading" }));
  const hintOf = async (response: Response) => ((await response.json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  assert.equal(await hintOf(await create()), undefined);
  now += 1_000;
  assert.equal(await hintOf(await relay()), undefined, "the direct chunks failed and fell back: still one upload");
  now += 60_000;
  assert.equal(await hintOf(await create()), "use_dev_loop");
});

test("a UI dump through /adb gets the /ui hint, also on a failed dump", async () => {
  const box = createHintBox();
  const shell = await box.begin(tapReq(["shell", "uiautomator dump /sdcard/ui.xml"]))(json({ exit_code: 0 }));
  assert.deepEqual(await shell.json(), { exit_code: 0, hints: [{ code: "use_ui_route", message: HINTS.use_ui_route }] });
  const other = createHintBox();
  const tty = await other.begin(tapReq(["exec-out", "uiautomator", "dump", "/dev/tty"]))(Response.json({ error: "x" }, { status: 503 }));
  assert.deepEqual(await tty.json(), { error: "x", hints: [{ code: "use_ui_route", message: HINTS.use_ui_route }] });
});

test("TalkBack the hard way gets the /talkback hint: raw touch also on errors, settings only on success", async () => {
  const hintOf = async (args: string[], response: Response) =>
    ((await (await createHintBox().begin(tapReq(args))(response)).json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  const refused = () => Response.json({ error: "invalid_input" }, { status: 400 });
  assert.equal(await hintOf(["emu", "event", "send", "EV_ABS:ABS_MT_SLOT:0"], refused()), "use_talkback_route");
  assert.equal(await hintOf(["shell", "sendevent /dev/input/event2 3 57 1"], json({ exit_code: 1 })), "use_talkback_route");
  assert.equal(await hintOf(["shell", "settings put secure enabled_accessibility_services com.google.android.marvin.talkback/.TalkBackService"], json({ exit_code: 0 })), "use_talkback_route");
  assert.equal(await hintOf(["shell", "settings get secure enabled_accessibility_services"], refused()), undefined);
  // An app start that names TalkBack is about TalkBack, not about opening an app.
  assert.equal(await hintOf(["shell", "am start -n com.google.android.marvin.talkback/.TalkBackPreferencesActivity"], json({ exit_code: 0 })), "use_talkback_route");
  assert.equal(await hintOf(["shell", "am start -n com.example/.Main"], json({ exit_code: 0 })), "use_apps_open");
  assert.equal(await hintOf(["shell", "getevent -lp"], json({ exit_code: 0 })), undefined);
});

test("A tap or swipe through /adb while TalkBack is on gets the talkback hint; with TalkBack off, the tap hint", async () => {
  const hintOf = async (args: string[], response: Response) =>
    ((await (await createHintBox().begin(tapReq(args))(response)).json()) as { hints?: { code: string }[] }).hints?.[0]?.code;
  const on = () => Response.json({ exit_code: 0, talkback_on: true }, { headers: { "x-emuly-talkback": "on" } });
  assert.equal(await hintOf(["shell", "input tap 100 200"], on()), "use_talkback_route");
  assert.equal(await hintOf(["shell", "input swipe 1 2 3 4"], on()), "use_talkback_route");
  assert.equal(await hintOf(["shell", "input tap 100 200"], json({ exit_code: 0 })), "tap_by_element");
  assert.equal(await hintOf(["shell", "input keyevent 4"], on()), undefined);
});
