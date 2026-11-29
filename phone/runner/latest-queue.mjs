// "Latest wins" send queue for runner pushes (install-notifier.mjs, links-notifier.mjs).
// Each key (one install operation, or "links") has its own loop. Only the newest value of a key
// waits: a newer value makes the older one stale, so events.mjs stops retrying it. Values of
// different keys never replace each other, so the final state of one install is never lost
// because another install moved on.

const timer = ms => new Promise(resolve => { const handle = setTimeout(resolve, ms); handle.unref?.(); });

/**
 * send(value, isStale) → result. Never throws out of the queue: a push is only a hint.
 * holdMs(key, value) → ms to wait before this value may go (a throttle). A newer value of the
 *   same key ends the wait at once, so a stage change never sits behind the throttle.
 * sent(key, value, result, superseded) runs after each send.
 */
export function createLatestQueue({ send, holdMs = () => 0, sent = () => {}, pause = timer }) {
  const pending = new Map();
  const loops = new Map();
  const wakes = new Map();

  async function loop(key) {
    while (pending.has(key)) {
      const value = pending.get(key);
      const left = holdMs(key, value);
      if (left > 0) {
        await Promise.race([pause(left), new Promise(resolve => { wakes.set(key, resolve); })]);
        wakes.delete(key);
        continue;
      }
      pending.delete(key);
      let result;
      try { result = await send(value, () => pending.has(key)); } catch { /* Push is a hint; never throw. */ }
      sent(key, value, result, pending.has(key));
    }
    // Deleted in the same tick as the last check, so a push after this starts a new loop.
    loops.delete(key);
  }

  return {
    push(key, value) {
      pending.set(key, value);
      wakes.get(key)?.();
      if (!loops.has(key)) loops.set(key, loop(key));
    },
    /** Resolves when no key is pending or sending. */
    async idle() { while (loops.size) await Promise.all([...loops.values()]); },
  };
}
