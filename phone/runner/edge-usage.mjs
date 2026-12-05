// Usage records for agent calls that came through the edge Worker (direct port 8791).
// Emuly never saw these calls, so the runner sends them in one signed batch (events.mjs,
// type "usage.batch"). Emuly then writes the activity rows, the key's last use, the phone's
// last activity and the anonymous API counts, as it does for calls it serves itself.
// A batch goes 5 s after its first record, so the dashboard's activity list stays close to live.
// Records hold no key, ticket, IP or command output. adb args are kept because Emuly's own
// activity rows keep them too (lib/phone/phone-activity.ts redacts them).

export const FLUSH_MS = 5_000;
/** A full batch goes at once. 50 records of at most 8 KB of args stay under Emuly's 512 KiB event limit. */
export const MAX_RECORDS = 50;
const ARGS_MAX_CHARS = 8 * 1024;

/** One record of an edge call. Undefined for a call that is not worth a record. */
export function edgeRecord({ payload, method, path, body, status, ms, bytesIn, bytesOut, reply = /** @type {any} */ (undefined), binary = false }) {
  const route = `${method} ${path.split("?")[0]}`;
  /** @type {Record<string, unknown>} */
  const record = { route, phoneId: payload.phoneId, userId: payload.userId, keyId: payload.keyId, status,
    ms: Math.max(0, Math.round(ms)), bytesIn, bytesOut, query: path.includes("?") ? path.slice(path.indexOf("?")) : "" };
  if (typeof payload.note === "string") record.note = payload.note;
  if (route === "POST /adb") {
    try {
      const args = JSON.parse(body.toString("utf8")).args;
      if (Array.isArray(args)) {
        let left = ARGS_MAX_CHARS;
        record.args = args.slice(0, 64).map(arg => { const text = String(arg).slice(0, Math.max(0, left)); left -= text.length; return text; });
      }
    } catch {}
    if (binary) record.binary = true;
  }
  if (reply && typeof reply === "object") {
    if (Number.isSafeInteger(reply.exit_code)) record.exitCode = reply.exit_code;
    if (reply.ran === true || reply.ran === false || reply.ran === "unknown") record.ran = reply.ran;
    if (typeof reply.errorCode === "string") record.errorCode = reply.errorCode.slice(0, 40);
  }
  return record;
}

/** Collects records and sends each batch once. send(records) never throws (events.mjs retries). */
export function createEdgeUsage({ send, flushMs = FLUSH_MS, max = MAX_RECORDS, timer = setTimeout }) {
  let pending = [];
  let scheduled;
  function flush() {
    scheduled = undefined;
    if (!pending.length) return;
    const batch = pending; pending = [];
    void Promise.resolve(send(batch)).catch(() => {});
  }
  return {
    record(record) {
      if (!record) return;
      pending.push(record);
      if (pending.length >= max) { clearTimeout(scheduled); flush(); return; }
      if (!scheduled) { scheduled = timer(flush, flushMs); scheduled?.unref?.(); }
    },
    flush,
    get size() { return pending.length; },
  };
}
