// Push the links and proxy state to Emuly (events.mjs "links.state"), so the Links panel needs no
// 30 s poll. The summary holds only what the panel shows. It goes only when it changed, and only
// the newest one waits during a network loss (latest-queue.mjs).
// seq is kept on disk, so after a runner restart Emuly still drops older pushes.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { createLatestQueue } from "./latest-queue.mjs";
import { linkOpen } from "./links-protocol.mjs";

export const LINKS_STATE_FILE = "/workspaces/.emuly/links-state.json";
export const LINKS_TICK_MS = 15_000;
/** After a send that failed for good, the same state goes again, but at most this often. */
export const LINKS_RESEND_MS = 5 * 60_000;

/** The panel's view of GET /links and GET /egress. `open` is linkOpen(), the rule the page also uses for an old runner. */
export function linksSummary(list, egress) {
  return {
    links: (list?.links ?? []).map(link => ({ port: link.port, route: link.route, open: linkOpen(link) })),
    egress: { mode: egress?.mode ?? "direct", port: egress?.port ?? null, lock: Boolean(egress?.lock),
      laptop_connected: typeof egress?.laptop_connected === "boolean" ? egress.laptop_connected : null,
      udp: egress?.udp === "blocked" ? "blocked" : "open" },
  };
}

export function createLinksNotifier({ read, send, file = LINKS_STATE_FILE, tickMs = LINKS_TICK_MS, resendMs = LINKS_RESEND_MS, log = () => {}, now = Date.now }) {
  let lastJson;
  // Set when the newest state did not reach Emuly. The tick then sends it again after resendMs.
  let failedAt;
  let seq;
  let checking;
  let again = false;
  // True while read() keeps failing, so a run of failures logs one line, not one each tick.
  let readFailing = false;
  const queue = createLatestQueue({
    send,
    // Only the newest state matters. Without a resend, an open tab could show it wrong until the next change.
    sent(_key, _view, ok, superseded) { if (!superseded) failedAt = ok ? undefined : now(); },
  });

  async function nextSeq() {
    if (seq === undefined) {
      const saved = await readFile(file, "utf8").then(text => Number(JSON.parse(text).seq), () => 0);
      seq = Number.isSafeInteger(saved) && saved > 0 ? saved : 0;
    }
    seq += 1;
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(`${file}.new`, JSON.stringify({ seq }), { mode: 0o600 });
      await rename(`${file}.new`, file);
    } catch { log("[links] could not save seq"); }
    return seq;
  }

  async function checkOnce() {
    let summary;
    try { summary = await read(); } catch {
      // A fixed text: the error can hold host data.
      if (!readFailing) log("[links] could not read the links state");
      readFailing = true;
      return;
    }
    readFailing = false;
    const json = JSON.stringify(summary);
    const resend = failedAt !== undefined && now() - failedAt >= resendMs;
    if (json === lastJson && !resend) return;
    failedAt = undefined;
    lastJson = json;
    queue.push("links", { seq: await nextSeq(), ...summary });
  }

  /** Reads the state again. Calls during a read join one more read, so the newest state wins. */
  function check() {
    if (checking) { again = true; return checking; }
    checking = (async () => {
      do { again = false; await checkOnce(); } while (again);
    })().finally(() => { checking = undefined; });
    return checking;
  }

  const tick = setInterval(() => { void check(); }, tickMs);
  tick.unref?.();

  return {
    check,
    stop() { clearInterval(tick); },
    /** Resolves when nothing is checked, pending or sending. */
    async idle() { while (checking) await checking; await queue.idle(); },
  };
}
