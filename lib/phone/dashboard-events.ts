import type { Session } from "../auth/session-store.ts";
import type { DatabaseQueries } from "../data/async-database.ts";
import { HEARTBEAT } from "../shared/event-stream.ts";
import type { AppInstall } from "./phone-apps-contract.ts";
import type { LinksSummary } from "./links-state.ts";
import { listPhones } from "./phones.ts";
import { readSyncError } from "./sync-gate.ts";

type Snapshot = Awaited<ReturnType<typeof readSnapshot>>;

export function dashboardEventReader(database: DatabaseQueries, session: Session) {
  let previousVersion: unknown;
  let previousInstallVersion: unknown;
  let snapshot: Snapshot | undefined;
  /** The version the page sees. It moves only when the payload changed, so a counter bump
      with the same data stays a heartbeat and never makes the page render again. */
  let shownVersion = 0;
  return async () => {
    const authorized = (await database.execute({
      sql: `SELECT COALESCE(c.version, 0) AS version, COALESCE(c.install_version, 0) AS install_version FROM sessions s
        JOIN users u ON u.id = s.user_id LEFT JOIN user_changes c ON c.user_id = s.user_id
        WHERE s.id = ? AND s.user_id = ? AND u.blocked = 0 AND s.expires_at > ?`,
      args: [session.id, session.userId, new Date().toISOString()],
    })).rows[0];
    if (!authorized) return undefined;
    const versionChanged = authorized.version !== previousVersion || !snapshot;
    if (!versionChanged && authorized.install_version === previousInstallVersion) return HEARTBEAT;

    // An install push changes only install_version, so the costly phone reads are reused.
    // A links push changes it the same way. The reads run at once, so they add no wait.
    const [current, installs, links] = await Promise.all([
      versionChanged ? readSnapshot(database, session.userId) : Promise.resolve(snapshot!),
      readInstalls(database, session.userId),
      readLinks(database, session.userId),
    ]);
    if (!snapshot || JSON.stringify(current) !== JSON.stringify(snapshot)) shownVersion = Number(authorized.version);
    // Keep the versions from before the reads so a concurrent write forces another snapshot.
    snapshot = current;
    previousVersion = authorized.version;
    previousInstallVersion = authorized.install_version;
    return { version: shownVersion, ...current, installs, links };
  };
}

async function readSnapshot(database: DatabaseQueries, userId: number) {
  const [phones, events, syncError] = await Promise.all([
    listPhones(userId, database),
    database.execute({ sql: "SELECT max(id) AS id FROM events WHERE user_id = ?", args: [userId] }),
    readSyncError(database, userId),
  ]);
  return { phones, events: events.rows, syncError };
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
