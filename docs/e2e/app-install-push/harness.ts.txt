// Runs the REAL runner modules (apps.mjs, install-notifier.mjs, events.mjs) on the laptop and
// sends signed install.state events to the local dev server. Raw scenarios post hand-made bodies.
// Usage: node --experimental-strip-types harness.ts <scenario> [codespace]
import { readFileSync, writeFileSync, appendFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
const R = "file:///C:/Users/ASUS/code/phonelink/";
const { createApps } = await import(R + "phone/runner/apps.mjs");
const { createInstallNotifier } = await import(R + "phone/runner/install-notifier.mjs");
const { createEvents, signEvent } = await import(R + "phone/runner/events.mjs");
const { runnerEventKey } = await import(R + "lib/phone/runner-events.ts");

const LOG = new URL("./harness-log.jsonl", import.meta.url);
const secret = /^EMULY_TOKEN_KEY=(.*)$/m.exec(readFileSync("C:/Users/ASUS/code/phonelink/.env.local", "utf8"))![1]!.trim().replace(/^"|"$/g, ""); // read locally, never logged
const URL_HTTPS = "https://localhost:4321/api/runner/events";
const scenario = process.argv[2]!;
const codespace = process.argv[3] ?? "push-new-cs";
const log = (entry: Record<string, unknown>) => {
  const line = JSON.stringify({ t: new Date().toISOString(), scenario, ...entry });
  appendFileSync(LOG, line + "\n"); console.log(line);
};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// The runner only accepts an https events URL; the dev server is http, so the fetcher rewrites it.
let networkDown = false;
const fetcher = async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  if (networkDown) { log({ send: body.type, seq: body.seq, stage: body.operation?.stage, result: "network down" }); throw new TypeError("network down"); }
  const response = await fetch(url.replace("https://", "http://"), init);
  const reply = await response.clone().json().catch(() => ({}));
  log({ send: body.type, seq: body.seq, stage: body.operation?.stage, bytes: body.operation?.bytesReceived, status: response.status, result: reply.result ?? reply.error });
  return response;
};

function eventsFor(cs: string) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-events-"));
  const file = join(dir, ".events");
  writeFileSync(file, `${URL_HTTPS}\n${runnerEventKey(cs, secret)}\n${cs}\n`);
  return createEvents({ file, fetcher, pause: (ms: number) => sleep(Math.min(ms, 1500)), log: (m: string) => log({ runnerLog: m }) });
}

/** The real runner stack: apps.mjs -> notifier -> events.mjs, as wired in runner.mjs. */
async function realRunner(cs: string, root = mkdtempSync(join(tmpdir(), "e2e-apps-")), install = async () => { await sleep(2500); }) {
  const events = eventsFor(cs);
  const notifier = createInstallNotifier({ send: (view: any, isStale: () => boolean) =>
    events.send("install.state", { seq: view.seq, operation: view }, { stale: isStale }) });
  // Fake Android SDK and adb: the real apps.mjs runs, only the device and the APK tools are fake.
  const sdk = mkdtempSync(join(tmpdir(), "e2e-sdk-")); mkdirSync(join(sdk, "build-tools", "34.0.0"), { recursive: true });
  let installed = false;
  const run = async (command: string, args: string[]) => {
    if (command === "readlink") return "/usr/lib/jvm/fake/bin/java";
    const text = args.join(" ");
    if (text.includes("apk summary")) { await sleep(1500); return "com.example.push 7 7.0"; }
    if (text.includes("min-sdk")) return "21";
    return "";
  };
  const adb = async (args: string[]) => {
    if (args[0] === "install") { await install(); installed = true; return "Success"; }
    if (args.includes("--show-versioncode")) return installed ? "package:com.example.push versionCode:7" : "";
    return "";
  };
  const apps = await createApps({ root, sdk, booted: async () => true, exclusive: async (work: () => Promise<unknown>) => work(),
    run, adb, onChange: (view: any) => notifier.notify(view) });
  return { apps, notifier, root };
}

async function upload(apps: any, bytes: number, chunk: number, gapMs: number) {
  const op = await apps.create({ source: "upload", key: randomUUID(), filename: "push-demo.apk", totalBytes: bytes });
  for (let offset = 0; offset < bytes; offset += chunk) {
    const part = Buffer.alloc(Math.min(chunk, bytes - offset), 65);
    await apps.content(op.id, part, offset, createHash("sha256").update(part).digest("hex"));
    await sleep(gapMs);
  }
  return op;
}

/** A raw signed POST, for bodies the real runner would never send. */
async function raw(body: unknown, { cs = codespace, key = runnerEventKey(cs, secret), sign = true } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const response = await fetch("http://localhost:4321/api/runner/events", { method: "POST", body: text,
    headers: { "content-type": "application/json", "x-emuly-phone": cs, "x-emuly-signature": sign ? signEvent(key, text) : "0".repeat(64) } });
  const reply = await response.json().catch(() => ({}));
  log({ raw: true, cs, size: text.length, status: response.status, result: reply.result ?? reply.error });
  return reply;
}
const op = (over: Record<string, unknown> = {}) => ({ id: randomUUID(), source: "url", filename: "raw.example.com", stage: "downloading",
  bytesReceived: 10, totalBytes: 100, canCancel: true, createdAt: new Date().toISOString(), ...over });

const scenarios: Record<string, () => Promise<void>> = {
  // Happy path: a real upload with many chunks, then validate, install, succeed.
  async upload() {
    const { apps, notifier } = await realRunner(codespace);
    const o = await upload(apps, 40 * 1024, 1024, 300);
    await apps.complete(o.id);
    await sleep(3000); await notifier.idle();
    log({ final: apps.status(o.id).stage, seq: apps.status(o.id).seq });
  },
  // A failed install: Android refuses the APK.
  async failed() {
    const { apps, notifier } = await realRunner(codespace, undefined, async () => { await sleep(1500); throw Object.assign(new Error("adb failed"), { stdout: "Failure [INSTALL_FAILED_INVALID_APK]", stderr: "" }); });
    const o = await upload(apps, 2048, 1024, 200);
    await apps.complete(o.id);
    await sleep(3000); await notifier.idle();
    log({ final: apps.status(o.id).stage });
  },
  // E5: the network is down during the upload, then back. Only the newest state is sent after.
  async network() {
    const { apps, notifier } = await realRunner(codespace);
    const o = await apps.create({ source: "upload", key: randomUUID(), filename: "offline.apk", totalBytes: 4096 });
    networkDown = true;
    for (let i = 0; i < 4; i++) { const p = Buffer.alloc(1024, 66); await apps.content(o.id, p, i * 1024, createHash("sha256").update(p).digest("hex")); await sleep(500); }
    await apps.complete(o.id);
    await sleep(4000);
    networkDown = false; log({ note: "network back" });
    await sleep(2000);
    // The next state change after the outage carries the current state.
    await notifier.idle();
    log({ final: apps.status(o.id).stage });
  },
  // E3: the runner restarts during an upload. The new runner expires it with seq + 1 from disk.
  async restart() {
    const first = await realRunner(codespace);
    const o = await first.apps.create({ source: "upload", key: randomUUID(), filename: "restart.apk", totalBytes: 4096 });
    const p = Buffer.alloc(1024, 67); await first.apps.content(o.id, p, 0, createHash("sha256").update(p).digest("hex"));
    await sleep(1500); await first.notifier.idle();
    log({ note: "runner restart", seqBefore: first.apps.status(o.id).seq });
    const second = await realRunner(codespace, first.root);
    await sleep(1500); await second.notifier.idle();
    log({ final: second.apps.status(o.id).stage, seqAfter: second.apps.status(o.id).seq });
  },
  // E1, E2 and an older operation: out of order, duplicate, late old operation.
  async order() {
    const a = op({ createdAt: new Date(Date.now() - 60_000).toISOString(), stage: "validating" });
    const b = op({ stage: "installing", filename: "order.example.com" });
    await raw({ type: "install.state", seq: 5, operation: b });
    await raw({ type: "install.state", seq: 3, operation: { ...b, stage: "downloading" } }); // E1 stale
    await raw({ type: "install.state", seq: 5, operation: b });                              // E2 already
    await raw({ type: "install.state", seq: 9, operation: a });                              // older op: stale
    await raw({ type: "install.state", seq: 6, operation: { ...b, stage: "succeeded", canCancel: false, packageId: "com.example.order" } });
  },
  // E7, E8, E9: forged, wrong phone, bad bodies. Nothing may change.
  async refuse() {
    const good = { type: "install.state", seq: 1, operation: op({ filename: "evil.example.com" }) };
    await raw(good, { sign: false });                                          // E8 bad signature
    await raw(good, { key: runnerEventKey(codespace, "x".repeat(48)) });       // E8 wrong key
    await raw(good, { cs: "push-stop-cs" });                                   // E7 stopped phone
    await raw(good, { cs: "push-other-cs" });                                  // E7 other user's phone (applies there only)
    await raw(good, { cs: "no-such-cs" });                                     // E7 unknown codespace
    await raw({ ...good, operation: op({ stage: "hacked" }) });               // E9 bad stage
    await raw({ ...good, operation: op({ message: "m".repeat(3000) }) });     // E9 long message
    await raw({ ...good, pad: "p".repeat(5000) });                             // E9 body > 4 KiB
    await raw({ ...good, seq: 0 });                                            // bad seq
    await raw({ ...good, operation: { ...op(), createdAt: undefined } });     // no createdAt
    await raw({ type: "boot.ready", attempt: "a", pad: "p".repeat(2000) });   // boot body > 1 KiB
    await raw("not json");
  },
  // E19: an old runner phone gets no pushes; a stray push for it still stores but the page polls.
  async old() { await raw({ type: "install.state", seq: 1, operation: op({ stage: "validating", filename: "old.example.com" }) }, { cs: "push-old-cs" }); },
  // One signed event with a fixed id: post <cs> <id> <seq> <stage>
  async post() { const [, , , , id, seq, stage, file] = process.argv; await raw({ type: "install.state", seq: Number(seq), operation: op({ id, stage, filename: file ?? "fixed.example.com", createdAt: "2026-11-29T05:00:00.000Z", canCancel: !["succeeded","failed"].includes(stage), packageId: stage === "succeeded" ? "com.example.fixed" : undefined }) }); },
  // D9: one push, then silence, so the page backstop must fire after 60 s.
  async silent() { await raw({ type: "install.state", seq: 1, operation: op({ stage: "validating", filename: "silent.example.com" }) }); },
};

if (!scenarios[scenario]) { console.error("scenarios:", Object.keys(scenarios).join(", ")); process.exit(2); }
const keepAlive = setInterval(() => {}, 1000); // The runner has an HTTP server; the harness needs this.
log({ start: true, codespace });
await scenarios[scenario]();
log({ end: true }); clearInterval(keepAlive);
