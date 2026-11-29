// Push app-install states to Emuly (events.mjs "install.state"). Latest wins for each operation:
// only its newest view waits, because Emuly needs the current state, not every byte-count step.
// URL downloads run in parallel, so each operation has its own queue key and throttle record.
// Byte progress repeats the same stage many times a second, so one operation and stage go at
// most once per throttleMs. A new stage goes at once: that changes the UI.
import { createLatestQueue } from "./latest-queue.mjs";
import { installFinished } from "./apps-protocol.mjs";

export function createInstallNotifier({ send, clock = Date.now, pause, throttleMs = 5000 }) {
  /** operation id → { stage, at } of the last view sent. Removed after a final stage. */
  const last = new Map();
  const queue = createLatestQueue({
    pause,
    holdMs(id, view) {
      const previous = last.get(id);
      if (!previous || previous.stage !== view.stage) return 0;
      return Math.max(0, previous.at + throttleMs - clock());
    },
    send(view, isStale) {
      last.set(view.id, { stage: view.stage, at: clock() });
      return send(view, isStale);
    },
    sent(id, view, _result, superseded) {
      if (!superseded && installFinished(view.stage)) last.delete(id);
    },
  });

  return {
    notify(view) {
      if (view) queue.push(view.id, view);
    },
    /** Resolves when nothing is pending or sending. */
    idle: queue.idle,
  };
}
