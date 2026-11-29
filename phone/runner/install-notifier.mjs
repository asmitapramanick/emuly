// Push app-install states to Emuly (events.mjs "install.state"). Latest wins: only the newest
// view waits, because Emuly needs the current state, not every byte-count step on the way.
// Byte progress repeats the same stage many times a second, so one operation and stage go at
// most once per throttleMs. A new stage or a new operation goes at once: those change the UI.

const timer = ms => new Promise(resolve => { const handle = setTimeout(resolve, ms); handle.unref?.(); });

export function createInstallNotifier({ send, clock = Date.now, pause = timer, throttleMs = 5000 }) {
  let pending;
  let last; // { id, stage, at } of the last view sent
  let running;
  let wake = () => {};

  async function loop() {
    while (pending) {
      const view = pending;
      if (last && last.id === view.id && last.stage === view.stage) {
        const left = last.at + throttleMs - clock();
        if (left > 0) {
          // A newer view wakes the wait, so a stage change does not sit behind the throttle.
          await Promise.race([pause(left), new Promise(resolve => { wake = resolve; })]);
          wake = () => {};
          continue;
        }
      }
      pending = undefined;
      last = { id: view.id, stage: view.stage, at: clock() };
      // isStale: a newer view waits, so events.mjs stops retrying this one.
      try { await send(view, () => pending !== undefined); } catch { /* Push is a hint; never throw. */ }
    }
    // Cleared in the same tick as the last check, so a notify after this starts a new loop.
    running = undefined;
  }

  return {
    notify(view) {
      if (!view) return;
      pending = view;
      wake();
      if (!running) running = loop();
    },
    /** Resolves when nothing is pending or sending. */
    async idle() { while (running) await running; },
  };
}
