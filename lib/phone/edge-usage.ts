// The runner's usage batch for agent calls that the edge Worker served (phone/runner/edge-usage.mjs).
// Emuly did not see these calls, so here it writes what it writes for its own calls: the activity row,
// the key's last use, the phone's last activity (for idle stop) and the anonymous API counts.
//
// Trust: the codespace user controls the runner, so a batch can be false. A record counts only for the
// phone whose key signed the batch, its owner, and that owner's own keys. Times come from Emuly's clock.
import type { Client } from "@libsql/client";
import { adbErrorReply, edgeAnswerStands } from "../edge/replies.ts";
import { cleanAgentNote } from "./agent-note.ts";

export const MAX_BATCH_RECORDS = 200;
const ROUTES = new Set(["POST /adb", "GET /ui", "GET /screenshot"]);

export type EdgeRecord = { route: string; phoneId: string; userId: number; keyId: number; status: number; ms: number;
  query: string; note?: string; args?: string[]; exitCode?: number; ran?: unknown; binary?: boolean };

export function parseEdgeRecords(value: unknown): EdgeRecord[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_BATCH_RECORDS) return undefined;
  const records: EdgeRecord[] = [];
  for (const item of value) {
    const r = item as Record<string, unknown>;
    if (!r || typeof r !== "object" || typeof r.route !== "string" || !ROUTES.has(r.route) || typeof r.phoneId !== "string"
      || !Number.isSafeInteger(r.userId) || !Number.isSafeInteger(r.keyId) || !Number.isSafeInteger(r.status) || !Number.isFinite(r.ms)) continue;
    records.push({ route: r.route, phoneId: r.phoneId, userId: r.userId as number, keyId: r.keyId as number, status: r.status as number,
      ms: Math.min(Math.max(0, Number(r.ms)), 3_600_000), query: typeof r.query === "string" ? r.query.slice(0, 40) : "",
      ...(typeof r.note === "string" ? { note: r.note } : {}),
      ...(Array.isArray(r.args) ? { args: r.args.slice(0, 64).map(arg => String(arg).slice(0, 4096)) } : {}),
      ...(Number.isSafeInteger(r.exitCode) ? { exitCode: r.exitCode as number } : {}),
      ...(r.ran !== undefined ? { ran: r.ran } : {}), ...(r.binary === true ? { binary: true } : {}) });
  }
  return records;
}

export type EdgeUsageDeps = {
  database: Client;
  recordAdb: (row: { userId: number; phoneId: string; args: string[]; agentKeyId: number; exitCode: number; note: string | null; at: number }) => Promise<void>;
  recordAction: (row: { userId: number; phoneId: string; agentKeyId: number; label: string; command: string; note: string | null; at: number }) => Promise<void>;
  count?: (call: { method: string; pathname: string; status: number; durationMs: number; error?: string }) => void;
  clock?: () => number;
};

/** What the agent saw for one record: its status and error code, as lib/edge/replies.ts built it. */
function shown(record: EdgeRecord) {
  if (record.status >= 200 && record.status < 300) return { status: 200, error: undefined };
  const value: Record<string, unknown> = record.ran === undefined ? {} : { ran: record.ran };
  const reply = adbErrorReply(record.phoneId, record.status, value, false);
  const error = reply.status === 503 && (record.status === 404 || record.status === 405) ? "runner_update_required"
    : reply.status === 409 ? "phone_conflict" : reply.status === 413 ? "output_too_large" : reply.status === 400 ? "invalid_input"
    : reply.status === 503 ? "adb_unavailable" : reply.status === 504 ? "adb_timeout" : "adb_failed";
  return { status: reply.status, error };
}

export async function applyEdgeUsage(codespace: string, records: EdgeRecord[], deps: EdgeUsageDeps): Promise<"applied" | "stale"> {
  const phone = (await deps.database.execute({ sql: "SELECT id, user_id FROM phones WHERE codespace_name = ? AND state = 'running'",
    args: [codespace] })).rows[0] as unknown as { id: string; user_id: number } | undefined;
  if (!phone) return "stale";
  const userId = Number(phone.user_id);
  const keys = new Set((await deps.database.execute({ sql: "SELECT id FROM agent_keys WHERE user_id = ?", args: [userId] })).rows.map(row => Number(row.id)));
  const now = (deps.clock ?? Date.now)();
  const at = new Date(now).toISOString();
  const used = new Set<number>();
  for (const record of records) {
    if (record.phoneId !== phone.id || record.userId !== userId || !keys.has(record.keyId)) continue;
    // A call that the Worker sent on to Emuly is counted there, not here.
    if (!edgeAnswerStands(record.route, record.status, record.ran)) continue;
    used.add(record.keyId);
    const note = cleanAgentNote(record.note);
    const ok = record.status >= 200 && record.status < 300;
    const params = new URLSearchParams(record.query);
    try {
      if (record.route === "POST /adb") {
        if (record.args?.length) await deps.recordAdb({ userId, phoneId: phone.id, args: record.args, agentKeyId: record.keyId,
          exitCode: ok ? (record.binary ? 0 : record.exitCode ?? -1) : -1, note, at: now });
      } else if (record.route === "GET /ui") {
        await deps.recordAction({ userId, phoneId: phone.id, agentKeyId: record.keyId, label: "Read the UI tree",
          command: `GET ui${params.get("all") === "1" ? "?all=1" : ""}`, note, at: now });
      } else {
        const scale = params.get("scale");
        await deps.recordAction({ userId, phoneId: phone.id, agentKeyId: record.keyId, label: "Took a screenshot",
          command: `GET screenshot${scale === null ? "" : `?scale=${Number(scale)}`}`, note, at: now });
      }
    } catch { /* One lost row never stops the batch. */ }
    const view = shown(record);
    const [method, path] = record.route.split(" ") as [string, string];
    deps.count?.({ method, pathname: `/v1/phones/${encodeURIComponent(phone.id)}${path}`, status: view.status, durationMs: record.ms, error: view.error });
  }
  if (!used.size) return "applied";
  // The key's last use (the settings page shows it) and the phone's last activity (idle stop reads it).
  await deps.database.batch([
    { sql: `UPDATE agent_keys SET last_used_at = ? WHERE user_id = ? AND id IN (${[...used].map(() => "?").join(", ")})`, args: [at, userId, ...used] },
    { sql: "UPDATE phones SET last_activity_at = ? WHERE id = ? AND user_id = ?", args: [at, phone.id, userId] },
  ], "write");
  return "applied";
}
