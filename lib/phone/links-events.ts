import type { Client } from "@libsql/client";
import { transaction } from "../data/async-database.ts";
import { decideLinksEvent, type LinksEvent, type LinksResult } from "./links-state.ts";

/** Stores the summary for the running phone of this codespace. Throws on a database failure. */
export async function applyLinksEvent(database: Client, codespace: string, event: LinksEvent, now: number): Promise<LinksResult> {
  const body = JSON.stringify(event.summary);
  return transaction(database, async queries => {
    const phone = (await queries.execute({ sql: "SELECT id, user_id FROM phones WHERE codespace_name = ? AND state = 'running'",
      args: [codespace] })).rows[0];
    // The user controls the codespace, so an event for any phone that is not running is dropped.
    if (!phone) return "stale";
    const row = (await queries.execute({ sql: "SELECT seq, body FROM phone_links_state WHERE phone_id = ?", args: [phone.id] })).rows[0];
    const decision = decideLinksEvent(row && { seq: Number(row.seq), body: String(row.body) }, { seq: event.seq, body });
    if (decision !== "apply") return decision;
    await queries.execute({ sql: `INSERT INTO phone_links_state (phone_id, seq, body, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(phone_id) DO UPDATE SET seq = excluded.seq, body = excluded.body, updated_at = excluded.updated_at`,
    args: [phone.id, event.seq, body, new Date(now).toISOString()] });
    // Only install_version: a version bump makes every open dashboard render the full page.
    await queries.execute({ sql: `INSERT INTO user_changes (user_id, version, install_version) VALUES (?, 0, 1)
      ON CONFLICT(user_id) DO UPDATE SET install_version = user_changes.install_version + 1`, args: [phone.user_id] });
    return "applied";
  });
}
