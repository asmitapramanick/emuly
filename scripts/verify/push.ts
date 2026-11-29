// pnpm verify:push: the runner pushes (install.state, links.state) end to end, close to production.
// It builds the app, starts `turso dev` (a local libSQL server) with all MIGRATIONS, starts the
// production server on a free port, seeds test users and phones, and runs each scenario of
// docs/verify-and-ci-plan.md section 2.4. Each scenario checks the HTTP answer, the database row
// and the message a stream client gets from /app/events. Exit 0 only when all pass.
// It uses fresh random token keys, never the .env.local key, and never connects to production.
// Flags: --skip-build (reuse .next), --only <text> (run the scenarios whose name has the text).
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Client } from "@libsql/client";
import { createClient } from "../../lib/data/async-database.ts";
import { migrateHosted } from "../../lib/data/hosted-migrations.ts";
import { insertSession } from "../../lib/auth/session-store.ts";
import { runnerEventKey } from "../../lib/phone/runner-events.ts";
import { adbEventMeta } from "../../lib/phone/agent-action.ts";
import { hotReadPlanFaults } from "../../lib/phone/hot-read-plans.ts";
import { createLinks, LINK_UNUSED_MS } from "../../phone/runner/links.mjs";
import { createSim, LINK_STATES, linksBody, operation, ROOT, sleep, upload, type LinkState, type LogEntry, type Sim } from "./runner-sim.ts";

const cwd = fileURLToPath(ROOT);
const LOG = new URL(".verify/push.jsonl", ROOT);
const argv = process.argv.slice(2);
const only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] ?? "" : "";

// The seeded world. User 1 owns the stream; user 2 is someone else.
const RUN = { id: "phone-a001", cs: "verify-run-cs" };
const STOPPED = { id: "phone-a002", cs: "verify-stop-cs" };
const DELETED = { id: "phone-a003", cs: "verify-del-cs" };
const OTHER = { id: "phone-b001", cs: "verify-other-cs" };

type Result = { group: string; name: string; ok: boolean; ms: number; detail: string };
const results: Result[] = [];
const children: ChildProcess[] = [];
const write = (entry: LogEntry) => appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...entry }) + "\n");

/** Fails the scenario with a message that says what was expected. */
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// ---------------------------------------------------------------- main

/** Builds, starts the database and the server, runs the scenarios, prints the table. */
async function main() {
  mkdirSync(new URL(".verify/", ROOT), { recursive: true });
  writeFileSync(LOG, "");
  const started = Date.now();
  let exitCode = 1;
  try {
    if (!argv.includes("--skip-build")) await step("pnpm build", () => run(process.execPath, ["node_modules/next/dist/bin/next", "build"]));
    const { database, env: databaseEnv, kind } = await startDatabase();
    databaseKind = kind;
    const key = randomBytes(32).toString("base64");
    const oldKey = randomBytes(32).toString("base64");
    const cookie = await seed(database);

    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const server = start(process.execPath, ["bin/server.mjs", "--production"], {
      PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "production", EMULY_BASE_URL: base, ...databaseEnv,
      // As on Vercel: instrumentation.ts starts no reconcile poller. Off Vercel it asks GitHub about
      // each running phone each 60 s; the seeded fake token cannot refresh, so it ends the test session.
      VERCEL: "1",
      EMULY_TOKEN_KEY: key, EMULY_TOKEN_KEY_OLD: oldKey, EMULY_COOKIE_INSECURE: "1",
    });
    await step("production server", () => until(async () => { const r = await fetch(`${base}/app/events`, { redirect: "manual" }); check(r.status === 307, `status ${r.status}`); }, 60_000, server));

    const runnerLogs: string[] = [];
    const sim = createSim({ base, secret: key, log: entry => {
      if (typeof entry.runnerLog === "string") runnerLogs.push(entry.runnerLog);
      write(entry);
    } });
    const world: World = { database, sim, base, cookie, key, oldKey, runnerLogs };
    for (const [group, name, scenario] of SCENARIOS) {
      if (only && !`${group} ${name}`.includes(only)) continue;
      await database.executeMultiple("DELETE FROM phone_app_installs; DELETE FROM phone_links_state;");
      sim.network.down = false;
      await record(group, name, () => scenario(world));
    }
    exitCode = results.every(result => result.ok) ? 0 : 1;
  } catch (error) {
    console.error(`verify:push stopped: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    for (const child of children) stop(child);
    printTable();
    console.log(`${results.filter(r => r.ok).length}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s. Log: .verify/push.jsonl`);
    process.exit(exitCode);
  }
}

// ---------------------------------------------------------------- scenarios

type World = { database: Client; sim: Sim; base: string; cookie: string; key: string; oldKey: string; runnerLogs: string[] };
type Scenario = (world: World) => Promise<string | void>;
type InstallView = { id: string; stage: string; seq?: number };
type Message = { version?: string; phones?: { id: string; state: string }[]; installs?: Record<string, InstallView>;
  links?: Record<string, { links: { port: number; open: boolean }[]; egress: { mode: string; laptop_connected: boolean | null } }>;
  log?: { id?: number }[]; actions?: { id: number }[] };

const FINAL = ["succeeded", "failed", "cancelled", "expired", "interrupted"];
const stored = async (database: Client, phoneId = RUN.id) => {
  const row = (await database.execute({ sql: "SELECT operation_id, seq, state FROM phone_app_installs WHERE phone_id = ?", args: [phoneId] })).rows[0];
  return row && { id: String(row.operation_id), seq: Number(row.seq), stage: (JSON.parse(String(row.state)) as InstallView).stage };
};
const push = (sim: Sim, seq: number, op: Record<string, unknown>, codespace = RUN.cs) => sim.raw({ type: "install.state", seq, operation: op }, { codespace });
async function finished(apps: { status(id: string): InstallView }, id: string, timeoutMs = 10_000) {
  await until(async () => check(FINAL.includes(apps.status(id).stage), `stage ${apps.status(id).stage}`), timeoutMs);
  return apps.status(id);
}

const SCENARIOS: [string, string, Scenario][] = [
  ["installs", "APK upload through every stage to done", async ({ sim, database, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    try {
      const { apps, notifier } = await sim.installRunner(RUN.cs);
      const from = sim.sent.length;
      const o = await upload(apps, { bytes: 8 * 1024, chunk: 1024 });
      await apps.complete(o.id);
      const end = await finished(apps, o.id);
      await notifier.idle();
      check(end.stage === "succeeded", `runner stage ${end.stage}`);
      const mine = sim.sent.slice(from).filter(s => s.key === o.id);
      check(mine.every(s => s.status === 200 && ["applied", "already"].includes(s.result ?? "")), `answers ${mine.map(s => `${s.status}/${s.result}`).join(",")}`);
      check(mine.at(-1)?.stage === "succeeded", "the last push is succeeded");
      const row = await stored(database);
      check(row?.id === o.id && row.stage === "succeeded" && row.seq === end.seq, `row ${JSON.stringify(row)}`);
      await stream.waitFor(m => m.installs?.[RUN.id]?.id === o.id && m.installs?.[RUN.id]?.stage === "succeeded", 6000, "stream shows succeeded");
      return `${mine.length} pushes, stages ${[...new Set(mine.map(s => s.stage))].join(">")}`;
    } finally { stream.close(); }
  }],
  ["installs", "two URL installs, one ends while the network is down", async ({ sim, database, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    try {
      const notifier = sim.installNotifier(RUN.cs, { maxPauseMs: 300 });
      const now = Date.now();
      const older = operation({ createdAt: new Date(now - 1000).toISOString(), filename: "older.example.com" });
      const newer = operation({ createdAt: new Date(now).toISOString(), filename: "newer.example.com" });
      notifier.notify({ ...older, seq: 1 }); notifier.notify({ ...newer, seq: 1 });
      await notifier.idle();
      sim.network.down = true;
      // The done goes first and the other install's progress after it: one shared "latest wins"
      // queue (runner 43) dropped the done here.
      notifier.notify({ ...newer, seq: 2, stage: "succeeded", canCancel: false, packageId: "com.example.newer" });
      notifier.notify({ ...older, seq: 2, bytesReceived: 50 });
      await sleep(800);
      sim.network.down = false;
      await notifier.idle();
      const done = sim.sent.find(s => s.key === newer.id && s.stage === "succeeded" && s.status === 200);
      check(done?.result === "applied", `done answer ${done?.result}`);
      const row = await stored(database);
      check(row?.id === newer.id && row.stage === "succeeded", `row ${JSON.stringify(row)}`);
      await stream.waitFor(m => m.installs?.[RUN.id]?.id === newer.id && m.installs?.[RUN.id]?.stage === "succeeded", 6000, "stream shows the newer done");
      return `done arrived after ${sim.sent.filter(s => s.key === newer.id && s.status === 0).length} failed tries`;
    } finally { stream.close(); }
  }],
  ["installs", "progress of two parallel installs: at most one push in 5 s each", async ({ sim }) => {
    const notifier = sim.installNotifier(RUN.cs);
    const from = sim.sent.length;
    const a = operation({ filename: "a.example.com" }); const b = operation({ filename: "b.example.com" });
    const until = Date.now() + 5500;
    for (let seq = 1; Date.now() < until; seq++) {
      notifier.notify({ ...a, seq, bytesReceived: seq }); notifier.notify({ ...b, seq, bytesReceived: seq });
      await sleep(100);
    }
    await notifier.idle();
    const gaps: number[] = [];
    for (const op of [a, b]) {
      const times = sim.sent.slice(from).filter(s => s.key === op.id).map(s => s.at);
      check(times.length >= 2, `${times.length} pushes for one install`);
      for (let i = 1; i < times.length; i++) gaps.push(times[i]! - times[i - 1]!);
    }
    check(gaps.every(gap => gap >= 4900), `gaps ${gaps.join(",")} ms`);
    return `gaps ${gaps.join(", ")} ms`;
  }],
  ["installs", "an old retry after a newer state is stale", async ({ sim, database }) => {
    const op = operation({ stage: "installing" });
    const first = await push(sim, 5, op);
    const late = await push(sim, 3, { ...op, stage: "downloading" });
    const again = await push(sim, 5, op);
    check(first.result === "applied" && late.result === "stale" && again.result === "already", `${first.result}, ${late.result}, ${again.result}`);
    const row = await stored(database);
    check(row?.seq === 5 && row.stage === "installing", `row ${JSON.stringify(row)}`);
  }],
  ["installs", "two operations in the same millisecond: one order wins both ways", async ({ sim, database }) => {
    const createdAt = new Date().toISOString();
    const a = operation({ id: `aaaaaaaa-${randomUUID().slice(9)}`, createdAt });
    const b = operation({ id: `bbbbbbbb-${randomUUID().slice(9)}`, createdAt });
    const answers: string[] = [];
    for (const order of [[a, b], [b, a]]) {
      await database.execute("DELETE FROM phone_app_installs");
      for (const op of order) answers.push(String((await push(sim, 1, op)).result));
      for (const op of order) answers.push(String((await push(sim, 2, op)).result)); // retries with a higher seq
      const row = await stored(database);
      check(row?.id === b.id, `order ${order.map(op => op.id[0]).join("")}: row ${row?.id.slice(0, 8)}`);
    }
    check(answers.join(",") === "applied,applied,stale,applied,applied,stale,applied,stale", answers.join(","));
    return "b wins both ways";
  }],
  ["installs", "runner restart during an upload: seq continues from disk", async ({ sim, database }) => {
    const first = await sim.installRunner(RUN.cs);
    const o = await first.apps.create({ source: "upload", key: randomUUID(), filename: "restart.apk", totalBytes: 4096 });
    await first.notifier.idle();
    const before = first.apps.status(o.id).seq!;
    const second = await sim.installRunner(RUN.cs, { root: first.root });
    await second.notifier.idle();
    const after = second.apps.status(o.id);
    check(after.stage === "expired" && after.seq! > before, `stage ${after.stage}, seq ${before} -> ${after.seq}`);
    const row = await stored(database);
    check(row?.seq === after.seq && row.stage === "expired", `row ${JSON.stringify(row)}`);
    return `seq ${before} -> ${after.seq}`;
  }],
  ["installs", "runner restart during install: interrupted", async ({ sim, database }) => {
    const first = await sim.installRunner(RUN.cs, { install: () => new Promise<void>(() => {}) }); // adb never answers
    const o = await upload(first.apps, { bytes: 1024, chunk: 1024 });
    await first.apps.complete(o.id);
    await until(async () => check(first.apps.status(o.id).stage === "installing", first.apps.status(o.id).stage), 5000);
    await first.notifier.idle();
    const second = await sim.installRunner(RUN.cs, { root: first.root });
    await second.notifier.idle();
    const row = await stored(database);
    check(second.apps.status(o.id).stage === "interrupted" && row?.stage === "interrupted", `runner ${second.apps.status(o.id).stage}, row ${row?.stage}`);
  }],
  ["installs", "failed and cancelled installs", async ({ sim, database, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    try {
      const failing = await sim.installRunner(RUN.cs, { install: async () => {
        throw Object.assign(new Error("adb failed"), { stdout: "Failure [INSTALL_FAILED_INVALID_APK]", stderr: "" }); } });
      const f = await upload(failing.apps, { bytes: 2048, chunk: 1024 });
      await failing.apps.complete(f.id);
      check((await finished(failing.apps, f.id)).stage === "failed", "runner failed");
      await failing.notifier.idle();
      check((await stored(database))?.stage === "failed", "row failed");
      await stream.waitFor(m => m.installs?.[RUN.id]?.stage === "failed", 6000, "stream shows failed");
      const cancelling = await sim.installRunner(RUN.cs);
      const c = await cancelling.apps.create({ source: "upload", key: randomUUID(), filename: "cancel.apk", totalBytes: 4096 });
      await cancelling.apps.cancel(c.id);
      check((await finished(cancelling.apps, c.id)).stage === "cancelled", "runner cancelled");
      await cancelling.notifier.idle();
      check((await stored(database))?.stage === "cancelled", "row cancelled");
      await stream.waitFor(m => m.installs?.[RUN.id]?.stage === "cancelled", 6000, "stream shows cancelled");
    } finally { stream.close(); }
  }],
  ["installs", "the phone stops during an install: no install on the stream", async ({ sim, database, base, cookie }) => {
    const op = operation();
    check((await push(sim, 1, op)).result === "applied", "push applied");
    const stream = await openStream(base, "/app/events", cookie);
    try {
      await stream.waitFor(m => m.installs?.[RUN.id]?.id === op.id, 6000, "stream shows the install");
      await database.execute({ sql: "UPDATE phones SET state = 'stopped' WHERE id = ?", args: [RUN.id] });
      await stream.waitFor(m => m.phones?.find(p => p.id === RUN.id)?.state === "stopped" && !m.installs?.[RUN.id], 6000, "stopped phone has no install");
      check((await push(sim, 2, op)).result === "stale", "a push for the stopped phone is stale");
    } finally {
      await database.execute({ sql: "UPDATE phones SET state = 'running' WHERE id = ?", args: [RUN.id] });
      stream.close();
    }
  }],

  ["links", "a link is added, waits, and is pruned with no tunnel", async ({ sim, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    const links = createLinks({ adb: async () => "", booted: async () => true, onChange: () => { void notifier.check(); } });
    const notifier = sim.linksRunner(RUN.cs, async () => ({ links: (await links.list()).links, egress: LINK_STATES.direct.egress }));
    try {
      await links.add({ ports: [8081], route: "ssh" });
      await notifier.idle();
      await stream.waitFor(m => m.links?.[RUN.id]?.links.some(l => l.port === 8081 && !l.open) ?? false, 6000, "stream shows 8081 waiting");
      // A fake clock: links.mjs removes a link that never got a tunnel after LINK_UNUSED_MS.
      await links.prune(Date.now() + LINK_UNUSED_MS);
      await notifier.idle();
      await stream.waitFor(m => m.links?.[RUN.id]?.links.length === 0, 6000, "stream shows the link gone");
      return "a listening tunnel needs /proc/net/tcp, so the open state is a raw state in the next scenario";
    } finally { notifier.stop(); links.clear(); stream.close(); }
  }],
  ["links", "a tunnel opens and drops; the laptop proxy drops back to direct", async ({ sim, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    let state: LinkState = "sshWait";
    const notifier = sim.linksRunner(RUN.cs, async () => LINK_STATES[state]);
    const show = async (name: LinkState, test: (m: Message) => boolean) => {
      state = name; await notifier.check(); await notifier.idle();
      await stream.waitFor(test, 6000, `stream shows ${name}`);
    };
    const mine = (m: Message) => m.links?.[RUN.id];
    try {
      await show("sshOpen", m => mine(m)?.links[0]?.open === true);
      await show("sshWait", m => mine(m)?.links[0]?.open === false);
      await show("proxyOn", m => mine(m)?.egress.mode === "laptop" && mine(m)?.egress.laptop_connected === true);
      await show("proxyPaused", m => mine(m)?.egress.laptop_connected === false);
      await show("direct", m => mine(m)?.egress.mode === "direct");
    } finally { notifier.stop(); stream.close(); }
  }],
  ["links", "read() fails 10 times: one log line", async ({ sim, runnerLogs }) => {
    let failing = true;
    const notifier = sim.linksRunner(RUN.cs, async () => { if (failing) throw new Error("secret host data"); return LINK_STATES.empty; });
    const from = runnerLogs.length;
    for (let i = 0; i < 10; i++) await notifier.check();
    const lines = runnerLogs.slice(from).filter(line => line.includes("could not read"));
    failing = false; await notifier.check();
    failing = true; await notifier.check();
    const after = runnerLogs.slice(from).filter(line => line.includes("could not read"));
    notifier.stop();
    check(lines.length === 1, `${lines.length} lines`);
    check(after.length === 2, "a new run of failures logs again");
    check(!runnerLogs.some(line => line.includes("secret host data")), "the error text is not logged");
  }],

  ["security", "bad signature, another phone's key, the old key, missing headers", async ({ sim, key, oldKey }) => {
    const body = linksBody(Date.now(), "sshWait");
    const answers = {
      bad: await sim.raw(body, { codespace: RUN.cs, sign: false }),
      other: await sim.raw(body, { codespace: RUN.cs, key: runnerEventKey(OTHER.cs, key) }),
      noPhone: await sim.raw(body, { codespace: RUN.cs, headers: { "x-emuly-phone": null } }),
      noSignature: await sim.raw(body, { codespace: RUN.cs, headers: { "x-emuly-signature": null } }),
      old: await sim.raw(body, { codespace: RUN.cs, key: runnerEventKey(RUN.cs, oldKey) }),
    };
    const got = Object.entries(answers).map(([name, a]) => `${name} ${a.status}/${a.result}`).join(", ");
    check(answers.bad.status === 401 && answers.other.status === 401 && answers.noSignature.status === 401, got);
    check(answers.noPhone.status === 400, got);
    check(answers.old.status === 200 && answers.old.result === "applied", got);
    return got;
  }],
  ["security", "a body over the limit in bytes, under it in characters", async ({ sim }) => {
    const install = { type: "install.state", seq: 1, operation: operation(), pad: "é".repeat(2100) };
    const links = { ...linksBody(Date.now(), "empty"), pad: "é".repeat(520) };
    const answers = [await sim.raw(install, { codespace: RUN.cs }), await sim.raw(links, { codespace: RUN.cs })];
    const sizes = [install, links].map(body => `${JSON.stringify(body).length} chars/${Buffer.byteLength(JSON.stringify(body))} bytes`);
    check(answers.every(a => a.status === 400), answers.map(a => `${a.status}/${a.result}`).join(", "));
    return sizes.join(", ");
  }],
  ["security", "a push for a stopped, deleted or unknown phone is stale", async ({ sim, database }) => {
    const answers: string[] = [];
    for (const codespace of [STOPPED.cs, DELETED.cs, "verify-none-cs"]) {
      answers.push(String((await push(sim, 1, operation(), codespace)).result));
      answers.push(String((await sim.raw(linksBody(Date.now(), "sshOpen"), { codespace })).result));
    }
    check(answers.every(a => a === "stale"), answers.join(","));
    const rows = (await database.execute({ sql: `SELECT (SELECT count(*) FROM phone_app_installs WHERE phone_id IN (?, ?))
      + (SELECT count(*) FROM phone_links_state WHERE phone_id IN (?, ?)) AS n`, args: [STOPPED.id, DELETED.id, STOPPED.id, DELETED.id] })).rows[0];
    check(Number(rows?.n) === 0, `${rows?.n} rows stored`);
  }],
  ["security", "/app/events with another user's phone, a deleted phone, no session", async ({ base, cookie }) => {
    const status = async (path: string, withCookie = true) => {
      const response = await fetch(`${base}${path}`, { headers: withCookie ? { cookie } : {}, redirect: "manual" });
      await response.body?.cancel(); return response.status;
    };
    const got = [await status(`/app/events?phone=${OTHER.id}`), await status(`/app/events?phone=${DELETED.id}`),
      await status("/app/events?phone=nonsense"), await status("/app/events", false)];
    // No cookie: proxy.ts sends the browser to /login before the route runs.
    check(got.join(",") === "404,404,404,307", got.join(","));
  }],
  ["security", "a push for another user's phone stays on that user's stream", async ({ sim, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    try {
      check((await push(sim, 1, operation(), OTHER.cs)).result === "applied", "applied for user 2");
      await sleep(2000);
      check(stream.messages.every(m => !m.installs?.[OTHER.id] && !m.links?.[OTHER.id]), "user 1 never sees phone-b001");
    } finally { stream.close(); }
  }],

  ["stream", "an install or links push changes installs or links, not version", async ({ sim, base, cookie }) => {
    const stream = await openStream(base, "/app/events", cookie);
    try {
      const first = await stream.waitFor(() => true, 6000, "first message");
      const op = operation();
      await push(sim, 1, op);
      const installed = await stream.waitFor(m => m.installs?.[RUN.id]?.id === op.id, 6000, "install on the stream");
      await sim.raw(linksBody(Date.now(), "relayOpen"), { codespace: RUN.cs });
      const linked = await stream.waitFor(m => m.links?.[RUN.id]?.links.length === 2, 6000, "links on the stream");
      check(installed.version === first.version && linked.version === first.version, `version ${first.version} -> ${installed.version} -> ${linked.version}`);
    } finally { stream.close(); }
  }],
  ["stream", "an agent adb row comes once as a Log row and keeps version", async ({ database, base, cookie }) => {
    const stream = await openStream(base, `/app/events?phone=${RUN.id}`, cookie);
    try {
      const first = await stream.waitFor(() => true, 6000, "first message");
      const id = await insertAction(database);
      await stream.waitFor(m => m.log?.some(row => row.id === id) ?? false, 6000, "the Log row");
      await sleep(2000); // Later reads must not send it again.
      const logged = stream.messages.flatMap(m => m.log ?? []).filter(row => row.id === id).length;
      const acted = stream.messages.flatMap(m => m.actions ?? []).filter(item => item.id === id).length;
      check(logged === 1 && acted === 1, `${logged} Log rows, ${acted} actions`);
      check(stream.messages.every(m => m.version === first.version), "version unchanged");
    } finally { stream.close(); }
  }],
  ["stream", "read delay: 4 s on a quiet phone, 400 ms after an agent action", async ({ database, base, cookie }) => {
    const stream = await openStream(base, `/app/events?phone=${RUN.id}`, cookie);
    try {
      await stream.waitFor(() => true, 6000, "first message");
      await until(async () => check(stream.beats.length >= 2, "two heartbeats"), 12_000);
      const quiet = stream.beats[1]! - stream.beats[0]!;
      await insertAction(database);
      await stream.waitFor(m => (m.actions?.length ?? 0) > 0, 6000, "the action");
      const from = stream.beats.length;
      await sleep(2500);
      const fast = stream.beats.slice(from);
      const gaps = fast.slice(1).map((at, i) => at - fast[i]!);
      check(quiet >= 3500 && quiet <= 5000, `quiet gap ${quiet} ms`);
      check(gaps.length >= 3 && gaps.every(gap => gap < 900), `active gaps ${gaps.join(",")} ms`);
      return `quiet ${quiet} ms, active ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} ms. The 1.5 s tier (30 s to 5 min) is in the phoneReadDelay unit test`;
    } finally { stream.close(); }
  }],
  ["stream", "a reconnect with no change: the same version", async ({ base, cookie }) => {
    const versions: string[] = [];
    for (let i = 0; i < 2; i++) {
      const stream = await openStream(base, "/app/events", cookie);
      versions.push(String((await stream.waitFor(() => true, 6000, "first message")).version));
      stream.close();
    }
    check(versions[0] === versions[1], versions.join(" -> "));
  }],

  ["database", "EXPLAIN QUERY PLAN of the hot reads on libSQL", async ({ database }) => {
    const sessionId = String((await database.execute("SELECT id FROM sessions LIMIT 1")).rows[0]?.id);
    const faults = await hotReadPlanFaults(database, { sessionId, userId: 1, phoneId: RUN.id, codespace: RUN.cs });
    check(faults.length === 0, faults.join("\n"));
  }],
];

/** An agent tap row, as recordPhoneAdb in lib/phone/phone-activity.ts writes it. */
async function insertAction(database: Client) {
  const args = ["shell", "input", "keyevent", "4"];
  const result = await database.execute({ sql: "INSERT INTO events (user_id, phone_id, ts, kind, message, meta) VALUES (1, ?, ?, 'adb', ?, ?)",
    args: [RUN.id, new Date().toISOString(), "adb shell input keyevent 4 [agent key 1]", adbEventMeta(args, 0, 1)] });
  return Number(result.lastInsertRowid);
}

// ---------------------------------------------------------------- the world

async function seed(database: Client) {
  const now = new Date().toISOString();
  await database.executeMultiple(`
    INSERT INTO users (id, github_id, login, token_cipher, token_scopes, created_at, last_seen_at)
    VALUES (1, 9000001, 'verify-user', X'00', 'codespace', '${now}', '${now}'), (2, 9000002, 'verify-other', X'00', 'codespace', '${now}', '${now}');
    INSERT INTO phones (id, user_id, codespace_name, repo_full_name, machine, state, created_at) VALUES
      ('${RUN.id}', 1, '${RUN.cs}', 'verify/template', 'basicLinux32gb', 'running', '${now}'),
      ('${STOPPED.id}', 1, '${STOPPED.cs}', 'verify/template', 'basicLinux32gb', 'stopped', '${now}'),
      ('${DELETED.id}', 1, '${DELETED.cs}', 'verify/template', 'basicLinux32gb', 'deleted', '${now}'),
      ('${OTHER.id}', 2, '${OTHER.cs}', 'verify/template', 'basicLinux32gb', 'running', '${now}');
  `);
  const session = await insertSession(database, 1);
  return `emuly_session=${session.value}`;
}

type Stream = { messages: Message[]; beats: number[]; close(): void;
  waitFor(test: (message: Message) => boolean, timeoutMs: number, what: string): Promise<Message> };

/** An EventSource client over fetch, so it can send the session cookie. The wire format is the same. */
async function openStream(base: string, path: string, cookie: string): Promise<Stream> {
  const abort = new AbortController();
  const response = await fetch(`${base}${path}`, { headers: { cookie, accept: "text/event-stream" }, signal: abort.signal });
  check(response.ok && response.body, `stream ${path}: ${response.status}`);
  const messages: Message[] = [];
  const beats: number[] = [];
  const waiters = new Set<() => void>();
  void (async () => {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let end: number;
        while ((end = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, end); buffer = buffer.slice(end + 2);
          if (frame.startsWith("data: ")) messages.push(JSON.parse(frame.slice(6)) as Message);
          else if (frame.startsWith(":")) beats.push(Date.now());
          for (const wake of waiters) wake();
        }
      }
    } catch { /* Closed by close(). */ }
  })();
  return { messages, beats, close: () => abort.abort(),
    waitFor(test, timeoutMs, what) {
      const from = 0;
      return new Promise((resolve, reject) => {
        const look = () => {
          const found = messages.slice(from).findLast(test);
          if (found) { done(); resolve(found); }
        };
        const timer = setTimeout(() => { done(); reject(new Error(`no stream message: ${what}`)); }, timeoutMs);
        const done = () => { clearTimeout(timer); waiters.delete(look); };
        waiters.add(look); look();
      });
    } };
}

// ---------------------------------------------------------------- processes and output

let databaseKind = "";

/**
 * `turso dev` (sqld) is the closest to Turso: network queries and the same server. sqld has no
 * Windows build, so without it the server uses a local libSQL file through the same client and
 * SQL. That run has no network hop between the server and the database; the table says so.
 */
async function startDatabase(): Promise<{ database: Client; env: Record<string, string>; kind: string }> {
  const dbPort = await freePort();
  const turso = start("turso", ["dev", "--port", String(dbPort)], {});
  const remote = createClient({ url: `http://127.0.0.1:${dbPort}` });
  try {
    await step("turso dev and MIGRATIONS", async () => { await until(() => remote.execute("SELECT 1"), 20_000, turso); await migrateHosted(remote); });
    // libsql:// with tls=0 passes the hosted check in lib/data/async-db.ts and talks plain HTTP to turso dev.
    return { database: remote, kind: "turso dev (sqld over HTTP)",
      env: { EMULY_DATABASE_URL: `libsql://127.0.0.1:${dbPort}?tls=0`, EMULY_DATABASE_AUTH_TOKEN: "verify-local" } };
  } catch (error) {
    remote.close();
    if (!turso.output.some(line => line.includes("sqld"))) throw error;
    console.log("sqld is not installed (it has no Windows build), so the server uses a local libSQL file.");
  }
  const file = fileURLToPath(new URL(".verify/push.db", ROOT));
  for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
  const database = createClient({ url: pathToFileURL(file).href });
  await step("libSQL file and MIGRATIONS", () => migrateHosted(database));
  return { database, kind: "libSQL file (no network hop)", env: { EMULY_DATABASE_URL: "", EMULY_DB: file } };
}

async function record(group: string, name: string, scenario: () => Promise<string | void>) {
  const at = Date.now();
  let result: Result;
  try { result = { group, name, ok: true, ms: 0, detail: (await scenario()) ?? "" }; }
  catch (error) { result = { group, name, ok: false, ms: 0, detail: error instanceof Error ? error.message : String(error) }; }
  result.ms = Date.now() - at;
  results.push(result);
  write({ result });
  console.log(`${result.ok ? "PASS" : "FAIL"} ${group}: ${name} (${result.ms} ms)${result.ok ? "" : ` - ${result.detail}`}`);
}

async function step(name: string, work: () => Promise<unknown>) {
  const at = Date.now();
  console.log(`... ${name}`);
  await work();
  write({ step: name, ms: Date.now() - at });
}

function start(command: string, args: string[], env: Record<string, string>) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  const name = command === process.execPath ? args[0]! : command;
  const output: string[] = [];
  const keep = (data: Buffer) => { for (const line of String(data).split("\n")) if (line.trim()) { output.push(line); write({ process: name, line }); } };
  child.stdout?.on("data", keep); child.stderr?.on("data", keep);
  return Object.assign(child, { output });
}

function run(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = start(command, args, {});
    child.on("exit", code => code === 0 ? resolve() : reject(new Error(`${args.join(" ")} exited ${code}:\n${child.output.slice(-20).join("\n")}`)));
  });
}

function stop(child: ChildProcess) {
  if (child.exitCode !== null || !child.pid) return;
  // turso dev starts sqld as a child, so on Windows the whole tree must go.
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

/** Repeats `work` until it does not throw. `process` stops the wait early if it exits. */
async function until(work: () => Promise<unknown>, timeoutMs: number, process?: ChildProcess & { output?: string[] }) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try { return await work(); } catch (error) {
      if (process && process.exitCode !== null) throw new Error(`process exited ${process.exitCode}:\n${process.output?.slice(-20).join("\n")}`);
      if (Date.now() > end) throw error;
      await sleep(200);
    }
  }
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => typeof address === "object" && address ? resolve(address.port) : reject(new Error("no port")));
    });
  });
}

function printTable() {
  if (!results.length) return;
  const rows = results.map(r => [r.ok ? "PASS" : "FAIL", r.group, r.name, `${(r.ms / 1000).toFixed(1)} s`]);
  const widths = [0, 1, 2, 3].map(i => Math.max(...rows.map(row => row[i]!.length)));
  console.log(`
Database: ${databaseKind}`);
  for (const row of rows) console.log(row.map((cell, i) => cell.padEnd(widths[i]!)).join("  "));
}

await main();
