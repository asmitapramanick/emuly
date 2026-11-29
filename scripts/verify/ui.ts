// pnpm verify:ui: the phone page in a real browser (Chromium), driven by real runner pushes.
// world.ts gives the production build, the local database, the server and the seeded session.
// The page's runner calls (/v1/phones/<id>/apps, app-installs, links, proxy) go to a fake runner
// in page.route, because no codespace runs. The pushes go to the real /api/runner/events.
// Each scenario checks what the page shows, that no page render (RSC request) ran, and that the
// console has no error. Screenshots go to .verify/ui/. Flags: --skip-build, --only <text>.
// See docs/verify-and-ci-plan.md section 3.
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import type { Client } from "@libsql/client";
import { adbEventMeta } from "../../lib/phone/agent-action.ts";
import { contexts, seal } from "../../lib/auth/crypto-core.ts";
import { choosePlan } from "../../lib/data/settings.ts";
import { createSim, LINK_STATES, operation, ROOT, sleep, upload, type LinkState, type LogEntry, type Sim } from "./runner-sim.ts";
import { check, RUN, startWorld, STOPPED, until, type World } from "./world.ts";

const LOG = new URL(".verify/ui.jsonl", ROOT);
const SHOTS = new URL(".verify/ui/", ROOT);
const argv = process.argv.slice(2);
const only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] ?? "" : "";
const write = (entry: LogEntry) => appendFileSync(LOG, JSON.stringify({ t: new Date().toISOString(), ...entry }) + "\n");

type Result = { name: string; ok: boolean; ms: number; detail: string };
const results: Result[] = [];

// ---------------------------------------------------------------- main

async function main() {
  rmSync(SHOTS, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(LOG, "");
  const started = Date.now();
  let exitCode = 1;
  let close = () => {};
  let browser: Browser | undefined;
  let kind = "";
  try {
    const world = await startWorld({ name: "ui", skipBuild: argv.includes("--skip-build"), log: write, httpsBase: true });
    close = world.close; kind = world.kind;
    // The phone page turns the pushes on for runner 42+ (installs) and 43+ (links), and shows the
    // Apps panel only when Android is ready.
    await world.database.execute({ sql: "UPDATE phones SET runner_version = 45, android_state = 'ready' WHERE id IN (?, ?)", args: [RUN.id, STOPPED.id] });
    await choosePlan(world.database, 1, "free"); // Else /app sends the user to /app/welcome.
    // A fake GitHub token that does not expire: an expired one makes the server refresh it, and a
    // failed refresh deletes the user's sessions (lib/github/github-token.ts).
    await world.database.execute({ sql: "UPDATE users SET token_cipher = ?, token_expires_at = '9999-01-01T00:00:00.000Z' WHERE id = 1",
      args: [seal("verify-fake-token", world.key, contexts.githubAccess(9000001))] });
    // No GitHub sync from the pages: the seeded token is fake, and a failed refresh ends the session.
    await world.database.execute("INSERT INTO user_syncs (user_id, next_at) VALUES (1, 9e15)");
    browser = await chromium.launch();
    const sim = createSim({ base: world.base, secret: world.key, log: write });
    for (const [name, scenario] of SCENARIOS) {
      if (only && !name.includes(only)) continue;
      await world.database.executeMultiple("DELETE FROM phone_app_installs; DELETE FROM phone_links_state;");
      sim.network.down = false;
      await record(name, () => scenario({ world, sim, browser: browser! }));
    }
    exitCode = results.every(result => result.ok) ? 0 : 1;
  } catch (error) {
    console.error(`verify:ui stopped: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await browser?.close().catch(() => {});
    close();
    printTable(kind);
    console.log(`${results.filter(r => r.ok).length}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(1)} s. Log: .verify/ui.jsonl, screenshots: .verify/ui/`);
    process.exit(exitCode);
  }
}

// ---------------------------------------------------------------- scenarios

type Ctx = { world: World; sim: Sim; browser: Browser };
type Scenario = (ctx: Ctx) => Promise<string | void>;
const phonePath = (id: string, tab?: string) => `/app/phones/${id}${tab ? `?tab=${tab}` : ""}`;
const appsPanel = (page: Page) => page.getByRole("region", { name: "Apps" });
const progress = (page: Page) => page.getByRole("article", { name: "Installation progress" });
const computer = (page: Page) => page.getByText("Your computer", { exact: true });

const SCENARIOS: [string, Scenario][] = [
  ["/app and the phone page at 1280x800 and 375x812", async ({ world, browser }) => {
    for (const [label, viewport] of [["desktop", { width: 1280, height: 800 }], ["mobile", { width: 375, height: 812 }]] as const) {
      const tab = await open(browser, world, "/app", { viewport });
      try {
        await tab.page.getByText("running", { exact: true }).first().waitFor({ timeout: 10_000 });
        await tab.page.screenshot({ path: shot(`app-${label}`), fullPage: true });
        await tab.page.goto(world.base + phonePath(RUN.id, "apps"));
        await appsPanel(tab.page).waitFor({ timeout: 10_000 });
        await tab.page.screenshot({ path: shot(`phone-${label}`), fullPage: true });
        tab.done();
      } finally { await tab.close(); }
    }
  }],
  ["install: upload to App installed, then failed, then cancelled, with no page render", async ({ world, sim, browser }) => {
    const tab = await open(browser, world, phonePath(RUN.id, "apps"));
    try {
      await appsPanel(tab.page).waitFor({ timeout: 10_000 });
      await tab.stream();
      const renders = tab.renders(), navigations = tab.navigations();
      // The real runner (apps.mjs → install-notifier.mjs → events.mjs), with a fake adb.
      const { apps, notifier } = await sim.installRunner(RUN.cs, { install: async () => { await sleep(1500); } });
      const o = await upload(apps, { bytes: 8 * 1024, chunk: 1024, gapMs: 150, filename: "ui-demo.apk" });
      await progress(tab.page).getByText("ui-demo.apk").waitFor({ timeout: 8000 });
      await tab.page.screenshot({ path: shot("install-uploading") });
      await apps.complete(o.id);
      await progress(tab.page).getByText("App installed").first().waitFor({ timeout: 15_000 });
      await notifier.idle();
      await tab.page.screenshot({ path: shot("install-succeeded") });
      let seq = 100;
      for (const [stage, text] of [["failed", "Installation failed"], ["cancelled", "Installation cancelled"]] as const) {
        const op = operation({ stage: "downloading", filename: `ui-${stage}.example.com` });
        await pushInstall(sim, ++seq, op);
        await progress(tab.page).getByText(`ui-${stage}.example.com`).waitFor({ timeout: 8000 });
        await pushInstall(sim, ++seq, { ...op, stage, canCancel: false, ...(stage === "failed" ? { error: "INSTALL_FAILED_INVALID_APK" } : {}) });
        await progress(tab.page).getByText(text).first().waitFor({ timeout: 8000 });
        await tab.page.screenshot({ path: shot(`install-${stage}`) });
      }
      check(tab.renders() === renders, `${tab.renders() - renders} RSC requests`);
      check(tab.navigations() === navigations, `${tab.navigations() - navigations} navigations after load: ${tab.navigated()}`);
      tab.done();
    } finally { await tab.close(); }
  }],
  ["links: wait, open, relay, laptop proxy, direct, with no page render", async ({ world, sim, browser }) => {
    const tab = await open(browser, world, phonePath(RUN.id));
    let state: LinkState = "empty";
    const notifier = sim.linksRunner(RUN.cs, async () => LINK_STATES[state]);
    try {
      await tab.stream();
      const renders = tab.renders();
      const show = async (name: LinkState, test: () => Promise<unknown>) => {
        state = name; await notifier.check(); await notifier.idle();
        await until(test, 8000);
        await tab.page.screenshot({ path: shot(`links-${name}`) });
      };
      const row = (port: number, text: string) => async () => check(await tab.page.getByText(`Port ${port}`).locator("..").getByText(text).count() > 0, `Port ${port} ${text}`);
      await show("sshWait", row(8081, "Waiting"));
      await show("sshOpen", row(8081, "Open"));
      await show("relayOpen", async () => { await row(8081, "Open")(); await row(3000, "Open")(); });
      await show("proxyOn", async () => check(await tab.page.getByText("Through your computer").count() === 1, "Internet: through your computer"));
      await show("direct", async () => check(await computer(tab.page).count() === 0, "the panel is gone"));
      check(tab.renders() === renders, `${tab.renders() - renders} RSC requests`);
      tab.done();
    } finally { notifier.stop(); await tab.close(); }
  }],
  ["links: the stored summary shows at load, with no runner read", async ({ world, sim, browser }) => {
    await world.database.execute({ sql: "UPDATE phones SET last_started_at = ? WHERE id = ?", args: [new Date(Date.now() - 600_000).toISOString(), RUN.id] });
    const notifier = sim.linksRunner(RUN.cs, async () => LINK_STATES.sshOpen);
    try {
      await notifier.check(); await notifier.idle();
      const at = Date.now();
      const tab = await open(browser, world, phonePath(RUN.id));
      try {
        // In the first HTML: no wait for the stream or a runner read.
        await tab.page.getByText("Port 8081").waitFor({ timeout: 5000 });
        const shownMs = Date.now() - at;
        check(await tab.page.getByText("Port 8081").locator("..").getByText("Open").count() > 0, "Port 8081 Open");
        await tab.stream();
        await sleep(2000);
        check(tab.runner.linkReads === 0 && tab.runner.proxyReads === 0, `runner reads: links ${tab.runner.linkReads}, proxy ${tab.runner.proxyReads}`);
        await tab.page.screenshot({ path: shot("links-stored") });
        tab.done();
        return `shown ${shownMs} ms after the page opened, 0 runner reads`;
      } finally { await tab.close(); }
    } finally { notifier.stop(); }
  }],
  ["links: a row from before the last start is not shown; one links and proxy read, at the same time", async ({ world, browser }) => {
    const started = new Date(Date.now() - 60_000).toISOString();
    await world.database.execute({ sql: "UPDATE phones SET last_started_at = ? WHERE id = ?", args: [started, RUN.id] });
    const old = { links: [{ port: 3000, route: "ssh", open: true }], egress: { mode: "direct", port: null, lock: false, laptop_connected: null, udp: "open" } };
    await world.database.execute({ sql: "INSERT INTO phone_links_state (phone_id, seq, body, updated_at) VALUES (?, 1, ?, ?)",
      args: [RUN.id, JSON.stringify(old), new Date(Date.parse(started) - 3_600_000).toISOString()] });
    const tab = await open(browser, world, phonePath(RUN.id));
    tab.runner.delayMs = 1000;
    tab.runner.links = [{ port: 5173, route: "ssh", listening: true }];
    try {
      await tab.page.getByText("Port 5173").waitFor({ timeout: 8000 });
      check(await tab.page.getByText("Port 3000").count() === 0, "the old run's Port 3000 shows");
      await tab.stream();
      await sleep(2000);
      check(await tab.page.getByText("Port 3000").count() === 0, "the stream brought back the old Port 3000");
      check(tab.runner.linkReads === 1 && tab.runner.proxyReads === 1, `runner reads: links ${tab.runner.linkReads}, proxy ${tab.runner.proxyReads}`);
      check(tab.runner.peak === 2, `links and proxy ran one after the other (peak ${tab.runner.peak})`);
      tab.done();
      return "old row hidden; links and proxy read once each, both at once";
    } finally { await tab.close(); }
  }],
  ["links: an old runner (42) polls links and proxy together every 30 s (fake clock)", async ({ world, browser }) => {
    await world.database.execute({ sql: "UPDATE phones SET runner_version = 42 WHERE id = ?", args: [RUN.id] });
    try {
      const tab = await open(browser, world, phonePath(RUN.id), { clock: true });
      tab.runner.delayMs = 500;
      try {
        const settled = () => tab.runner.inFlight === 0;
        await until(async () => check(tab.runner.linkReads === 1 && tab.runner.proxyReads === 1 && settled(), `first reads ${tab.runner.linkReads}/${tab.runner.proxyReads}`), 8000);
        check(tab.runner.peak === 2, `first poll peak ${tab.runner.peak}`);
        tab.runner.peak = 0;
        await tab.page.clock.runFor(31_000);
        await until(async () => check(tab.runner.linkReads === 2 && tab.runner.proxyReads === 2 && settled(), `after 31 s ${tab.runner.linkReads}/${tab.runner.proxyReads}`), 5000);
        check(tab.runner.peak === 2, `second poll peak ${tab.runner.peak}`);
        tab.done({ ignore: /EventSource|events/ });
        return "2 polls, each with links and proxy at once";
      } finally { await tab.close(); }
    } finally { await world.database.execute({ sql: "UPDATE phones SET runner_version = 45 WHERE id = ?", args: [RUN.id] }); }
  }],
  ["an agent adb row: the Log tab shows it once, the screen gets one action", async ({ world, browser }) => {
    const tab = await open(browser, world, phonePath(RUN.id));
    try {
      await tab.stream();
      const renders = tab.renders();
      const id = await insertAction(world.database);
      const log = tab.page.getByRole("tabpanel");
      // The Log shows the adb row in words (lib/phone/agent-action.ts): keyevent 4 is "Press Back".
      await log.getByText("Press Back", { exact: true }).first().waitFor({ timeout: 8000 });
      await sleep(3000); // Later reads must not add it again.
      const rows = await log.getByText("Press Back", { exact: true }).count();
      const actions = await tab.page.evaluate(id => (window as unknown as { verifyActions: number[] }).verifyActions.filter(a => a === id).length, id);
      check(rows === 1 && actions === 1, `${rows} Log rows, ${actions} actions`);
      check(tab.renders() === renders, `${tab.renders() - renders} RSC requests`);
      await tab.page.screenshot({ path: shot("agent-action") });
      tab.done();
      return "the action reaches the screen overlay (emuly:actions); drawing the mark needs the video (Part C)";
    } finally { await tab.close(); }
  }],
  ["install backstop: no push for 60 s asks once, 120 s asks again (fake clock)", async ({ world, sim, browser }) => {
    const tab = await open(browser, world, phonePath(RUN.id, "apps"), { clock: true });
    try {
      await appsPanel(tab.page).waitFor({ timeout: 10_000 });
      await tab.stream();
      const op = operation({ stage: "installing", canCancel: false, filename: "ui-silent.example.com" });
      tab.runner.operations = [op];
      await pushInstall(sim, 1, op);
      await progress(tab.page).getByText("ui-silent.example.com").waitFor({ timeout: 8000 });
      const asks = () => tab.runner.installReads;
      const before = asks();
      await tab.page.clock.runFor(45_000);
      await sleep(500);
      check(asks() === before, `asked after 45 s (${asks() - before})`);
      await tab.page.clock.runFor(30_000); // 75 s: one 15 s tick after the 60 s mark.
      await until(async () => check(asks() === before + 1, `asks after 75 s: ${asks() - before}`), 3000);
      await tab.page.clock.runFor(60_000); // 135 s.
      await until(async () => check(asks() === before + 2, `asks after 135 s: ${asks() - before}`), 3000);
      tab.done({ ignore: /EventSource|events/ });
      return "asked at 60-75 s and 120-135 s";
    } finally { await tab.close(); }
  }],
  ["a stopped phone: the install panel is empty, a push for it changes nothing", async ({ world, sim, browser }) => {
    await world.database.execute({ sql: "UPDATE phones SET state = 'stopped' WHERE id = ?", args: [STOPPED.id] });
    const tab = await open(browser, world, phonePath(STOPPED.id, "apps"));
    try {
      await tab.stream();
      const reply = await pushInstall(sim, 1, operation({ filename: "ui-stopped.example.com" }), STOPPED.cs);
      check(reply.result === "stale", `push answer ${reply.result}`);
      await sleep(3000);
      check(await progress(tab.page).count() === 0, "an install shows");
      await tab.page.screenshot({ path: shot("stopped-phone") });
      tab.done();
    } finally { await tab.close(); }
  }],
];

const pushInstall = (sim: Sim, seq: number, op: Record<string, unknown>, codespace = RUN.cs) =>
  sim.raw({ type: "install.state", seq, operation: op }, { codespace });

/** An agent key row, as recordPhoneAdb in lib/phone/phone-activity.ts writes it. */
async function insertAction(database: Client) {
  const args = ["shell", "input", "keyevent", "4"];
  const next = Number((await database.execute("SELECT coalesce(max(id), 0) + 1 AS n FROM events")).rows[0]?.n);
  await database.execute({ sql: "INSERT INTO events (id, user_id, phone_id, ts, kind, message, meta) VALUES (?, 1, ?, ?, 'adb', ?, ?)",
    args: [next, RUN.id, new Date().toISOString(), `adb shell input keyevent 4 [agent key ${next}]`, adbEventMeta(args, 0, 1)] });
  return next;
}

// ---------------------------------------------------------------- the browser

/** The fake runner of one tab. links and proxy reads are counted; `delayMs` holds their replies, `peak` is the most at once. */
type FakeRunner = { operations: unknown[]; installReads: number; linkReads: number; proxyReads: number; links: unknown[];
  delayMs: number; inFlight: number; peak: number };
type Tab = { page: Page; context: BrowserContext; runner: FakeRunner;
  renders(): number; navigations(): number; navigated(): string; stream(): Promise<void>;
  /** Fails on a console error or a failed request since the open. */
  done(opts?: { ignore?: RegExp }): void; close(): Promise<void> };

/**
 * A new context with the seeded session cookie, at `path`. The runner calls of the page go to a
 * fake runner. `clock`: Playwright's fake clock, installed before the page loads.
 */
async function open(browser: Browser, world: World, path: string, { viewport = { width: 1280, height: 800 }, clock = false } = {}): Promise<Tab> {
  const context = await browser.newContext({ viewport });
  const host = new URL(world.base).hostname;
  await context.addCookies([{ name: "emuly_session", value: world.session, domain: host, path: "/", httpOnly: true, sameSite: "Lax" }]);
  const runner: FakeRunner = { operations: [], installReads: 0, linkReads: 0, proxyReads: 0, links: [], delayMs: 0, inFlight: 0, peak: 0 };
  await context.route(/\/v1\/phones\/[^/]+\/(apps|app-installs|links|proxy)(\?|$)/, async route => {
    const name = /\/(apps|app-installs|links|proxy)(\?|$)/.exec(route.request().url())![1];
    if (name === "app-installs") runner.installReads++;
    const linkCall = name === "links" || name === "proxy";
    if (name === "links") runner.linkReads++;
    if (name === "proxy") runner.proxyReads++;
    if (linkCall) {
      runner.peak = Math.max(runner.peak, ++runner.inFlight);
      await sleep(runner.delayMs);
      runner.inFlight--;
    }
    const body = { apps: { apps: [] }, "app-installs": { operations: runner.operations }, links: { links: runner.links },
      proxy: { mode: "direct", port: null, lock: false, laptop_connected: null, udp: "open" } }[name!];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  // The phone card still: the server takes it from the runner through GitHub, and no codespace runs.
  await context.route(/\/app\/phones\/[^/]+\/screen\.png/, route => route.fulfill({ status: 200, contentType: "image/png", body: PIXEL }));
  // VERCEL=1 renders the Vercel Analytics tags; only Vercel serves their scripts.
  await context.route(/\/_vercel\//, route => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  // The overlay's input: each agent action the stream hands to the screen.
  await context.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { verifyActions: number[] }).verifyActions = seen;
    window.addEventListener("emuly:actions", event => {
      for (const item of (event as CustomEvent<{ actions?: { id: number }[] }>).detail?.actions ?? []) seen.push(item.id);
    });
  });
  const page = await context.newPage();
  if (clock) await page.clock.install();
  const errors: string[] = [];
  let renders = 0, streams = 0;
  const navigations: string[] = [];
  page.on("console", message => { if (message.type() === "error") errors.push(`console: ${message.text()}`); });
  page.on("pageerror", error => errors.push(`page: ${error.message}`));
  page.on("requestfailed", (request: Request) => {
    // A navigation aborts the open stream and the link prefetches.
    if (request.failure()?.errorText !== "net::ERR_ABORTED") errors.push(`failed: ${request.method()} ${new URL(request.url()).pathname} ${request.failure()?.errorText}`);
  });
  page.on("response", response => { if (response.status() >= 400) errors.push(`${response.status()}: ${new URL(response.url()).pathname}`); });
  page.on("request", request => {
    if (request.headers()["rsc"] === "1" || request.url().includes("_rsc=")) renders++;
    if (request.url().includes("/app/events")) streams++;
  });
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations.push(frame.url()); });
  await page.goto(world.base + path);
  return {
    page, context, runner,
    renders: () => renders, navigations: () => navigations.length, navigated: () => navigations.join(" "),
    stream: () => until(async () => check(streams > 0, "no /app/events stream"), 10_000).then(() => sleep(1500)).then(() => {}),
    done({ ignore } = {}) {
      const left = errors.filter(error => !ignore?.test(error) && !VIDEO.test(error));
      check(left.length === 0, left.slice(0, 5).join("\n"));
    },
    // The last view of each tab, for a failed scenario.
    async close() {
      const name = `last-${++tabs}`;
      await page.screenshot({ path: shot(name) }).catch(() => {});
      write({ tab: name, url: page.url(), errors });
      await context.close();
    },
  };
}

let tabs = 0;
/**
 * The live video asks the runner for a ticket, and no codespace runs, so the server refuses it and
 * the console logs that. Part C checks the video on a real phone. A navigation also aborts the still.
 */
const VIDEO = /stream-ticket|Failed to load resource: the server responded with a status of 403|screen\.png net::ERR_ABORTED/;
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const shot = (name: string) => new URL(`${name}.png`, SHOTS).pathname.replace(/^\/([A-Za-z]:)/, "$1");

// ---------------------------------------------------------------- output

async function record(name: string, scenario: () => Promise<string | void>) {
  const at = Date.now();
  let result: Result;
  try { result = { name, ok: true, ms: 0, detail: (await scenario()) ?? "" }; }
  catch (error) { result = { name, ok: false, ms: 0, detail: error instanceof Error ? error.message : String(error) }; }
  result.ms = Date.now() - at;
  results.push(result);
  write({ result });
  console.log(`${result.ok ? "PASS" : "FAIL"} ${name} (${result.ms} ms)${result.ok ? "" : ` - ${result.detail}`}`);
}

function printTable(kind: string) {
  if (!results.length) return;
  const rows = results.map(r => [r.ok ? "PASS" : "FAIL", r.name, `${(r.ms / 1000).toFixed(1)} s`]);
  const widths = [0, 1, 2].map(i => Math.max(...rows.map(row => row[i]!.length)));
  console.log(`\nDatabase: ${kind}. Browser: Chromium (Playwright).`);
  for (const row of rows) console.log(row.map((cell, i) => cell.padEnd(widths[i]!)).join("  "));
}

await main();
