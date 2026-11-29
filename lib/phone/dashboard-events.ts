import type { Session } from "../auth/session-store.ts";
import type { DatabaseQueries } from "../data/async-database.ts";
import { HEARTBEAT } from "../shared/event-stream.ts";
import type { AppInstall } from "./phone-apps-contract.ts";
import type { LinksSummary } from "./links-state.ts";
import { listPhones } from "./phones.ts";
import { readSyncError } from "./sync-gate.ts";
import { latestPhoneEventId, parseDisplaySize, readPhoneActions, readPhoneLog, type AgentActionEvent, type Display } from "./agent-actions-feed.ts";
import type { LogRow } from "@/components/ui/log-feed";
import { viewVersion } from "./view-version.ts";

type Snapshot = Awaited<ReturnType<typeof readSnapshot>>;

/** The phone page's stream also carries that phone's agent actions. The route checked the phone is the user's. */
export type PhoneFeedOptions = {
  phoneId: string;
  /** Reads the display size from the runner. Null when the runner cannot tell. */
  readDisplay: (userId: number, phoneId: string) => Promise<Display | null>;
  now?: () => number;
};

/** 400 ms for 30 s after an agent action, the old /actions speed. */
const ACTIVE_MS = 400;
const ACTIVE_FOR_MS = 30_000;
/** A running phone's page reads at least this often, so the first mark after quiet shows within 1.5 s. */
const RUNNING_MS = 1500;
/** A runner that could not tell the display size is asked again at most this often. */
const DISPLAY_RETRY_MS = 60_000;

export function dashboardEventReader(database: DatabaseQueries, session: Session, phone?: PhoneFeedOptions) {
  let previousVersion: unknown;
  let previousInstallVersion: unknown;
  let snapshot: Snapshot | undefined;
  let installs: Record<string, AppInstall> = {};
  let links: Record<string, LinksSummary> = {};
  const now = phone?.now ?? Date.now;
  /** Action cursor. Undefined until the first read seeds it, so older actions are never sent. */
  let cursor: number | undefined;
  /** The last read hit the batch limit, so read again even without a version change. */
  let moreActions = false;
  let display: Display | null = null;
  let displayTriedAt = -Infinity;
  let lastActionAt = -Infinity;
  /** Log cursor, seeded with the action cursor. It runs apart because it reads every kind of row. */
  let logCursor: number | undefined;
  let moreLog = false;
  const read = async () => {
    const authorized = (await database.execute({
      sql: `SELECT COALESCE(c.version, 0) AS version, COALESCE(c.install_version, 0) AS install_version FROM sessions s
        JOIN users u ON u.id = s.user_id LEFT JOIN user_changes c ON c.user_id = s.user_id
        WHERE s.id = ? AND s.user_id = ? AND u.blocked = 0 AND s.expires_at > ?`,
      args: [session.id, session.userId, new Date().toISOString()],
    })).rows[0];
    if (!authorized) return undefined;
    const versionChanged = authorized.version !== previousVersion || !snapshot;
    const pushChanged = versionChanged || authorized.install_version !== previousInstallVersion;
    // Each adb row raises the version, so a quiet tab reads no actions.
    const actionsDue = phone !== undefined && cursor !== undefined && (versionChanged || moreActions);
    const logDue = phone !== undefined && logCursor !== undefined && (versionChanged || moreLog);
    if (!pushChanged && !actionsDue && !logDue) return HEARTBEAT;

    // An install push changes only install_version, so the costly phone reads are reused.
    // A links push changes it the same way. The reads run at once, so they add no wait.
    const [current, nextInstalls, nextLinks, seed, batch, logBatch] = await Promise.all([
      versionChanged ? readSnapshot(database, session.userId) : Promise.resolve(snapshot!),
      pushChanged ? readInstalls(database, session.userId) : Promise.resolve(installs),
      pushChanged ? readLinks(database, session.userId) : Promise.resolve(links),
      phone && cursor === undefined ? latestPhoneEventId(database, session.userId, phone.phoneId) : Promise.resolve(undefined),
      actionsDue ? readPhoneActions(database, session.userId, phone.phoneId, cursor!) : Promise.resolve(undefined),
      logDue ? readPhoneLog(database, session.userId, phone.phoneId, logCursor!) : Promise.resolve(undefined),
    ]);
    // Keep the versions from before the reads so a concurrent write forces another snapshot.
    snapshot = current;
    installs = nextInstalls;
    links = nextLinks;
    previousVersion = authorized.version;
    previousInstallVersion = authorized.install_version;
    // The page renders the same key from the same data, so a reconnect with no change never renders.
    const message = { version: viewVersion(current.phones, current.syncError), ...current, installs, links };
    if (!phone) return message;

    if (seed !== undefined) cursor = logCursor = seed;
    let log: LogRow[] = [];
    if (logBatch) {
      logCursor = logBatch.last;
      moreLog = logBatch.full;
      log = logBatch.log;
    }
    let actions: AgentActionEvent[] = [];
    if (batch) {
      cursor = batch.last;
      moreActions = batch.full;
      actions = batch.actions;
      display = parseDisplaySize(batch.displaySize);
      if (actions.length) lastActionAt = now();
      if (!display && actions.some(item => item.action.type === "tap" || item.action.type === "swipe")) display = await fillDisplay(phone);
    }
    return { ...message, actions, display, log };
  };

  /** Reads the size from the runner once and stores it, so later streams need no runner call. */
  async function fillDisplay({ phoneId, readDisplay }: PhoneFeedOptions): Promise<Display | null> {
    if (now() - displayTriedAt < DISPLAY_RETRY_MS) return null;
    displayTriedAt = now();
    const value = await readDisplay(session.userId, phoneId);
    if (!value) return null;
    // The 60 s wait is only for a runner that failed. After an agent changes `wm size`, the next tap reads at once.
    displayTriedAt = -Infinity;
    // display_size is not a dashboard column, so this write raises no version and causes no render.
    // A failed write only costs a runner call on the next stream.
    try {
      await database.execute({ sql: "UPDATE phones SET display_size = ? WHERE id = ? AND user_id = ?",
        args: [`${value.width}x${value.height}`, phoneId, session.userId] });
    } catch { /* The marks still use the value. */ }
    return value;
  }

  /** The wait before the next read. Without a phone it keeps the stream's own rules. */
  const nextDelay = (defaultMs: number) => {
    if (!phone) return defaultMs;
    if (now() - lastActionAt < ACTIVE_FOR_MS) return Math.min(defaultMs, ACTIVE_MS);
    const running = snapshot?.phones.some(item => item.id === phone.phoneId && item.state === "running");
    return running ? Math.min(defaultMs, RUNNING_MS) : defaultMs;
  };
  return Object.assign(read, { nextDelay });
}

async function readSnapshot(database: DatabaseQueries, userId: number) {
  const [phones, syncError] = await Promise.all([listPhones(userId, database), readSyncError(database, userId)]);
  return { phones, syncError };
}

/** The latest install of each phone. The runner pushed it and the server checked it before storing. */
async function readInstalls(database: DatabaseQueries, userId: number) {
  const rows = (await database.execute({ sql: "SELECT phone_id, state FROM phone_app_installs WHERE user_id = ?", args: [userId] })).rows;
  return Object.fromEntries(rows.map(row => [String(row.phone_id), JSON.parse(String(row.state)) as AppInstall])) as Record<string, AppInstall>;
}

/** The latest links summary of each running phone of this user. The server checked it before storing. */
async function readLinks(database: DatabaseQueries, userId: number) {
  const rows = (await database.execute({ sql: `SELECT l.phone_id, l.body FROM phone_links_state l JOIN phones p ON p.id = l.phone_id
    WHERE p.user_id = ? AND p.state = 'running'`, args: [userId] })).rows;
  return Object.fromEntries(rows.map(row => [String(row.phone_id), JSON.parse(String(row.body)) as LinksSummary])) as Record<string, LinksSummary>;
}
