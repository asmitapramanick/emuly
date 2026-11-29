import type { Client } from "@libsql/client";
import { transaction } from "../data/async-database.ts";
import { bumpPushVersion, runningPhoneOf } from "./runner-push-store.ts";
import { decideLinksEvent, type LinksEvent, type LinksResult } from "./links-state.ts";

/** Stores the summary for the running phone of this codespace. Throws on a database failure. */
export async function applyLinksEvent(database: Client, codespace: string, event: LinksEvent, now: number): Promise<LinksResult> {
  const body = JSON.stringify(event.summary);
  return transaction(database, async queries => {
    const phone = await runningPhoneOf(queries, codespace);
    if (!phone) return "stale";
    const row = (await queries.execute({ sql: "SELECT seq, body FROM phone_links_state WHERE phone_id = ?", args: [phone.id] })).rows[0];
    const decision = decideLinksEvent(row && { seq: Number(row.seq), body: String(row.body) }, { seq: event.seq, body });
    if (decision !== "apply") return decision;
    await queries.execute({ sql: `INSERT INTO phone_links_state (phone_id, seq, body, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(phone_id) DO UPDATE SET seq = excluded.seq, body = excluded.body, updated_at = excluded.updated_at`,
    args: [phone.id, event.seq, body, new Date(now).toISOString()] });
    await bumpPushVersion(queries, phone.userId);
    return "applied";
  });
}
