// One links push scenario against a running server (by default the dev server), for a manual
// look in the browser. pnpm verify:push runs the full checked set on its own server.
// Usage: node --experimental-strip-types scripts/verify/links-cli.ts <scenario> [codespace] [arg]
// EMULY_VERIFY_BASE sets the server (default http://localhost:4321). The key comes from .env.local.
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSim, devTokenKey, LINK_STATES, sleep, type LinkState, type LogEntry } from "./runner-sim.ts";

const LOG = new URL("../../.verify/links-cli.jsonl", import.meta.url);
const base = process.env.EMULY_VERIFY_BASE ?? "http://localhost:4321";
const scenario = process.argv[2] ?? "";
const codespace = process.argv[3] ?? "links-new-cs";
const log = (entry: LogEntry) => {
  const line = JSON.stringify({ t: new Date().toISOString(), ms: Date.now(), scenario, ...entry });
  try { appendFileSync(LOG, line + "\n"); } catch { /* .verify/ may not exist yet; the console has the line. */ }
  console.log(line);
};
const sim = createSim({ base, secret: devTokenKey(), log });

/** The real notifier. `set` changes the fake runner state and waits for the push. */
function runner(opts: { tickMs?: number; resendMs?: number } = {}) {
  let state: LinkState = "empty";
  const notifier = sim.linksRunner(codespace, async () => LINK_STATES[state], { ...opts, file: join(tmpdir(), `verify-links-seq-${codespace}.json`) });
  const set = async (name: LinkState) => { state = name; log({ state: name }); await notifier.check(); await notifier.idle(); };
  return { notifier, set, put: (name: LinkState) => { state = name; log({ state: name }); } };
}

const scenarios: Record<string, () => Promise<void>> = {
  // Network down during three changes. Only the newest goes after it comes back.
  async network() {
    const r = runner();
    await r.set("sshWait");
    sim.network.down = true; log({ note: "network down" });
    for (const name of ["sshOpen", "relayOpen", "relayWait"] as const) { r.put(name); void r.notifier.check(); await sleep(2500); }
    sim.network.down = false; log({ note: "network back" });
    await r.notifier.idle(); r.notifier.stop();
  },
  // Resend after a send that failed for good. The state does not change.
  async resend() {
    const r = runner({ tickMs: 1000, resendMs: 4000 });
    sim.network.down = true; await r.set("relayWait");
    sim.network.down = false; log({ note: "network back, state unchanged" });
    await sleep(15_000); await r.notifier.idle(); r.notifier.stop();
  },
  // A browser walk: one state each gap (argument 4, default 8000 ms).
  async browser() {
    const gap = Number(process.argv[4] ?? 8000);
    const r = runner();
    for (const name of ["sshWait", "sshOpen", "relayOpen", "relayWait", "removed", "proxyOn", "proxyPaused", "proxyLocked", "direct"] as const) {
      await r.set(name); await sleep(gap);
    }
    r.notifier.stop();
  },
  // One state: set <codespace> <state>
  async set() {
    const name = process.argv[4] as LinkState;
    if (!(name in LINK_STATES)) throw new Error(`states: ${Object.keys(LINK_STATES).join(", ")}`);
    const r = runner(); await r.set(name); r.notifier.stop();
  },
};

if (!scenarios[scenario]) { console.error("scenarios:", Object.keys(scenarios).join(", ")); process.exit(2); }
const keepAlive = setInterval(() => {}, 1000); // The notifier timers are unref'd.
log({ start: true, codespace });
await scenarios[scenario]!();
log({ end: true }); clearInterval(keepAlive);
