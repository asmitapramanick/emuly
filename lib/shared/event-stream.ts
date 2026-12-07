export const HEARTBEAT = Symbol("SSE heartbeat");

export type EventStreamOptions<T = unknown> = {
  /** Time between reads while the stream is active. */
  intervalMs?: number;
  /** Time between reads after `quietAfterMs` with no change. Defaults to `intervalMs` (no slow down). */
  quietIntervalMs?: number;
  /** How long after the last change the stream stays active. */
  quietAfterMs?: number;
  /** Changes the wait the rules above chose, for example to read faster while an agent acts. */
  delay?: (defaultMs: number) => number;
  /** Called once when the connection ends, with how long it was open. For diagnostics. */
  onClose?: (openMs: number) => void;
  /** A cursor the browser returns in Last-Event-ID when EventSource reconnects. */
  id?: (value: T) => number | undefined;
};

/**
 * The wait before the next read. Most Active CPU of an SSE stream is its reads, and most open
 * tabs see no change for minutes. So a stream reads fast only near a change. The first snapshot
 * is not a change: a new connection (each 270 s rotation) starts quiet.
 */
function nextReadDelay(lastChangeAt: number, now: number, options: Pick<EventStreamOptions, "intervalMs" | "quietIntervalMs" | "quietAfterMs">) {
  const fast = options.intervalMs ?? 1500;
  const quiet = options.quietIntervalMs ?? fast;
  return now - lastChangeAt < (options.quietAfterMs ?? 60_000) ? fast : quiet;
}

/** One bounded connection. EventSource reconnects after rotation or transport failure. */
export function eventStream<T>(request: Request, read: () => Promise<T | undefined>, options: EventStreamOptions<T> = {}) {
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(270_000)]);
  const encoder = new TextEncoder();
  let previous = "";
  let lastChangeAt = -Infinity;
  const openedAt = Date.now();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        while (!signal.aborted) {
          const value = await read();
          if (value === undefined) break;
          if (signal.aborted || (controller.desiredSize ?? 0) <= 0) break;
          const next = value === HEARTBEAT ? previous : JSON.stringify(value);
          if (next !== previous) {
            if (previous) lastChangeAt = Date.now();
            const id = options.id?.(value);
            const frame = id === undefined ? `data: ${next}\n\n` : `id: ${id}\ndata: ${next}\n\n`;
            controller.enqueue(encoder.encode(frame)); previous = next;
          }
          else controller.enqueue(encoder.encode(": heartbeat\n\n"));
          const base = nextReadDelay(lastChangeAt, Date.now(), options);
          const delay = options.delay ? options.delay(base) : base;
          await new Promise<void>(resolve => {
            const done = () => { clearTimeout(timer); signal.removeEventListener("abort", done); resolve(); };
            const timer = setTimeout(done, delay);
            signal.addEventListener("abort", done, { once: true });
            if (signal.aborted) done();
          });
        }
      } catch { /* Closing prompts the browser to reconnect and authorize again. */ }
      finally {
        try { controller.close(); } catch { /* Reader cancelled. */ }
        try { options.onClose?.(Date.now() - openedAt); } catch { /* Diagnostics never break the stream. */ }
      }
    },
    cancel() { abort.abort(); },
  }, { highWaterMark: 1 });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
}
