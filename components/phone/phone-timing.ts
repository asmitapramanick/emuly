// Fixed, bounded, write-only browser observations. No phone content enters this module.
type TimingCode = "first_decoded" | "first_painted" | "presence" | "reconnect" | "screenshot_fallback" | "direct_path";
type TimingReason = "none" | "socket_closed" | "decoder_failed" | "queue_full" | "hidden" | "stale" | "phone_stopped" | "timeout" | "connection_failed";
type Queued = { attemptId: string; code: TimingCode; durationMs: number; visible: boolean; reason: TimingReason; at: number };

/**
 * Reports wait here and go in one POST: 60 s after the first one, at 20, or at once on page close.
 * One POST per report was 15% of Vercel Active CPU (sample, 3 Dec 2026). Each record carries its age,
 * so the server stores the time it happened, and the 330 s presence lease still holds (240 s + 60 s).
 */
const FLUSH_MS = 60_000;
const FLUSH_AT = 20;
const queues = new Map<string, Queued[]>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what waits now. The player calls it on dispose, so no report is left behind. */
export function flushPhoneTiming(beacon = false) { flush(beacon); }

function flush(beacon: boolean) {
  clearTimeout(timer); timer = undefined;
  const now = performance.now();
  for (const [url, list] of queues) {
    queues.delete(url);
    const body = JSON.stringify({ records: list.map(({ at, ...r }) => ({ ...r, ageMs: Math.min(600_000, Math.max(0, Math.round(now - at))) })) });
    /** `beacon` is for page close: sendBeacon outlives the page. Its POST carries Origin and the Blob type sets Content-Type. */
    if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) continue;
    void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }
}

export function phoneTiming(id: string, attemptId: string | undefined, started: number) {
  return (code: TimingCode, reason: TimingReason = "none", beacon = false) => {
    if (!attemptId) return;
    const url = `/app/phones/${encodeURIComponent(id)}/timing`;
    const list = queues.get(url) ?? [];
    queues.set(url, list);
    list.push({ attemptId, code, durationMs: Math.min(1800000, Math.max(0, Math.round(performance.now() - started))),
      visible: !document.hidden, reason, at: performance.now() });
    if (beacon || list.length >= FLUSH_AT) flush(beacon);
    else timer ??= setTimeout(() => flush(false), FLUSH_MS);
  };
}
