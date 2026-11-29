import type { DatabaseQueries } from "../data/async-database.ts";

/**
 * Shared steps of the runner state pushes (install-events.ts, links-events.ts).
 * Both run inside the caller's transaction.
 */

/**
 * The running phone of this codespace. The user controls the codespace, so an event for a phone
 * that is not running is dropped: the damage stays inside that user's own running phone.
 */
export async function runningPhoneOf(queries: DatabaseQueries, codespace: string): Promise<{ id: string; userId: number } | undefined> {
  const row = (await queries.execute({ sql: "SELECT id, user_id FROM phones WHERE codespace_name = ? AND state = 'running'",
    args: [codespace] })).rows[0];
  return row ? { id: String(row.id), userId: Number(row.user_id) } : undefined;
}

/**
 * Tells open dashboard streams that pushed state changed. The column is `install_version` because
 * install pushes came first; links pushes raise it too. An old migration cannot be renamed.
 * It is not `version`: a version bump makes every open dashboard render the full page.
 */
export async function bumpPushVersion(queries: DatabaseQueries, userId: number): Promise<void> {
  await queries.execute({ sql: `INSERT INTO user_changes (user_id, version, install_version) VALUES (?, 0, 1)
    ON CONFLICT(user_id) DO UPDATE SET install_version = user_changes.install_version + 1`, args: [userId] });
}
