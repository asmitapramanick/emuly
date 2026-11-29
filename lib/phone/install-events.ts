import type { Client } from "@libsql/client";
import { transaction } from "../data/async-database.ts";
import { parseAppInstall } from "./phone-response.ts";
import type { AppInstall } from "./phone-apps-contract.ts";

/**
 * Runner push of app install state (docs/app-install-push-plan.md). The server keeps only the
 * latest operation for each phone. A push is a hint: the page has its own backstop for a lost event.
 */

export type InstallEvent = { seq: number; operation: AppInstall & { createdAt: string } };
type Stored = { operationId: string; seq: number; createdAt: string };
export type InstallResult = "applied" | "already" | "stale";

/** Checks the wire body. Undefined for a bad shape, so the caller answers 400. */
export function parseInstallEvent(value: { seq?: unknown; operation?: unknown }): InstallEvent | undefined {
  if (!Number.isSafeInteger(value.seq) || Number(value.seq) < 1) return undefined;
  try {
    const operation = parseAppInstall(value.operation);
    // createdAt orders two operations, so an event without it cannot be placed.
    if (operation.createdAt === undefined) return undefined;
    return { seq: Number(value.seq), operation: operation as InstallEvent["operation"] };
  } catch { return undefined; }
}

/** Retries can arrive out of order. seq orders states of one operation; createdAt orders operations. */
export function decideInstallEvent(stored: Stored | undefined, incoming: { operationId: string; seq: number; createdAt: string }) {
  if (!stored) return "apply";
  if (stored.operationId !== incoming.operationId) {
    return Date.parse(incoming.createdAt) >= Date.parse(stored.createdAt) ? "apply" : "stale";
  }
  if (incoming.seq > stored.seq) return "apply";
  return incoming.seq === stored.seq ? "already" : "stale";
}

/** Stores the event for the running phone of this codespace. Throws on a database failure. */
export async function applyInstallEvent(database: Client, codespace: string, event: InstallEvent, now: number): Promise<InstallResult> {
  const { operation, seq } = event;
  return transaction(database, async queries => {
    const phone = (await queries.execute({ sql: "SELECT id, user_id FROM phones WHERE codespace_name = ? AND state = 'running'",
      args: [codespace] })).rows[0];
    // The user controls the codespace, so an event for any phone that is not running is dropped.
    if (!phone) return "stale";
    const row = (await queries.execute({ sql: "SELECT operation_id, seq, created_at FROM phone_app_installs WHERE phone_id = ?",
      args: [phone.id] })).rows[0];
    const stored = row && { operationId: String(row.operation_id), seq: Number(row.seq), createdAt: String(row.created_at) };
    const decision = decideInstallEvent(stored, { operationId: operation.id, seq, createdAt: operation.createdAt });
    if (decision !== "apply") return decision;
    await queries.execute({ sql: `INSERT INTO phone_app_installs (phone_id, user_id, operation_id, seq, created_at, state, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(phone_id) DO UPDATE SET user_id = excluded.user_id, operation_id = excluded.operation_id,
      seq = excluded.seq, created_at = excluded.created_at, state = excluded.state, received_at = excluded.received_at`,
    args: [phone.id, phone.user_id, operation.id, seq, operation.createdAt, JSON.stringify(operation), now] });
    // Only install_version: a version bump makes every open dashboard render the full page.
    await queries.execute({ sql: `INSERT INTO user_changes (user_id, version, install_version) VALUES (?, 0, 1)
      ON CONFLICT(user_id) DO UPDATE SET install_version = user_changes.install_version + 1`, args: [phone.user_id] });
    return "applied";
  });
}
