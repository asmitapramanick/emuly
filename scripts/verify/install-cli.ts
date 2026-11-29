// One install push scenario against a running server (by default the dev server), for a manual
// look in the browser. pnpm verify:push runs the full checked set on its own server.
// Usage: node --experimental-strip-types scripts/verify/install-cli.ts <scenario> [codespace]
// EMULY_VERIFY_BASE sets the server (default http://localhost:4321). The key comes from .env.local.
import { appendFileSync } from "node:fs";
import { createSim, devTokenKey, operation, sleep, upload, type LogEntry } from "./runner-sim.ts";

const LOG = new URL("../../.verify/install-cli.jsonl", import.meta.url);
const base = process.env.EMULY_VERIFY_BASE ?? "http://localhost:4321";
const scenario = process.argv[2] ?? "";
const codespace = process.argv[3] ?? "push-new-cs";
const log = (entry: LogEntry) => {
  const line = JSON.stringify({ t: new Date().toISOString(), scenario, ...entry });
  try { appendFileSync(LOG, line + "\n"); } catch { /* .verify/ may not exist yet; the console has the line. */ }
  console.log(line);
};
const sim = createSim({ base, secret: devTokenKey(), log });
const raw = async (body: unknown, opts: { cs?: string; key?: string; sign?: boolean } = {}) => {
  const reply = await sim.raw(body, { codespace: opts.cs ?? codespace, key: opts.key, sign: opts.sign });
  log({ raw: true, cs: opts.cs ?? codespace, ...reply });
};

const scenarios: Record<string, () => Promise<void>> = {
  // Happy path: a real upload with many chunks, then validate, install, succeed.
  async upload() {
    const { apps, notifier } = await sim.installRunner(codespace, { install: async () => { await sleep(2500); } });
    const o = await upload(apps, { bytes: 40 * 1024, chunk: 1024, gapMs: 300, filename: "push-demo.apk" });
    await apps.complete(o.id);
    await sleep(3000); await notifier.idle();
    log({ final: apps.status(o.id).stage, seq: apps.status(o.id).seq });
  },
  // Android refuses the APK.
  async failed() {
    const { apps, notifier } = await sim.installRunner(codespace, { install: async () => {
      await sleep(1500); throw Object.assign(new Error("adb failed"), { stdout: "Failure [INSTALL_FAILED_INVALID_APK]", stderr: "" });
    } });
    const o = await upload(apps, { bytes: 2048, chunk: 1024, gapMs: 200 });
    await apps.complete(o.id);
    await sleep(3000); await notifier.idle();
    log({ final: apps.status(o.id).stage });
  },
  // The network is down during the upload, then back. Only the newest state is sent after.
  async network() {
    const { apps, notifier } = await sim.installRunner(codespace);
    sim.network.down = true;
    const o = await upload(apps, { bytes: 4096, chunk: 1024, gapMs: 500, filename: "offline.apk" });
    await apps.complete(o.id);
    await sleep(4000);
    sim.network.down = false; log({ note: "network back" });
    await sleep(2000); await notifier.idle();
    log({ final: apps.status(o.id).stage });
  },
  // The runner restarts during an upload. The new runner expires it with seq + 1 from disk.
  async restart() {
    const first = await sim.installRunner(codespace);
    const o = await upload(first.apps, { bytes: 1024, chunk: 1024, filename: "restart.apk" });
    await sleep(1500); await first.notifier.idle();
    log({ note: "runner restart", seqBefore: first.apps.status(o.id).seq });
    const second = await sim.installRunner(codespace, { root: first.root });
    await sleep(1500); await second.notifier.idle();
    log({ final: second.apps.status(o.id).stage, seqAfter: second.apps.status(o.id).seq });
  },
  // Out of order, duplicate, late old operation.
  async order() {
    const a = operation({ createdAt: new Date(Date.now() - 60_000).toISOString(), stage: "validating" });
    const b = operation({ stage: "installing", filename: "order.example.com" });
    await raw({ type: "install.state", seq: 5, operation: b });
    await raw({ type: "install.state", seq: 3, operation: { ...b, stage: "downloading" } });
    await raw({ type: "install.state", seq: 5, operation: b });
    await raw({ type: "install.state", seq: 9, operation: a });
    await raw({ type: "install.state", seq: 6, operation: { ...b, stage: "succeeded", canCancel: false, packageId: "com.example.order" } });
  },
  // One push, then silence, so the page backstop must fire after 60 s.
  async silent() { await raw({ type: "install.state", seq: 1, operation: operation({ stage: "validating", filename: "silent.example.com" }) }); },
};

if (!scenarios[scenario]) { console.error("scenarios:", Object.keys(scenarios).join(", ")); process.exit(2); }
const keepAlive = setInterval(() => {}, 1000); // The notifier timers are unref'd.
log({ start: true, codespace });
await scenarios[scenario]!();
log({ end: true }); clearInterval(keepAlive);
