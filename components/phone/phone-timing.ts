// Fixed, bounded, write-only browser observations. No phone content enters this module.
type TimingCode = "first_decoded" | "first_painted" | "presence" | "reconnect" | "screenshot_fallback" | "direct_path";
type TimingReason = "none" | "socket_closed" | "decoder_failed" | "queue_full" | "hidden" | "stale" | "phone_stopped" | "timeout" | "connection_failed";
export function phoneTiming(id: string, attemptId: string | undefined, started: number) {
  /** `beacon` is for page close: sendBeacon outlives the page. Its POST carries Origin and the Blob type sets Content-Type. */
  return (code: TimingCode, reason: TimingReason = "none", beacon = false) => {
    if (!attemptId) return;
    const url = `/app/phones/${encodeURIComponent(id)}/timing`;
    const body = JSON.stringify({ attemptId, code, durationMs: Math.min(1800000, Math.max(0, Math.round(performance.now() - started))),
      visible: !document.hidden, reason });
    if (beacon && typeof navigator !== "undefined" && navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) return;
    void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  };
}
