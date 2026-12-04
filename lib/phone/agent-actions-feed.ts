import type { DatabaseQueries } from "../data/async-database.ts";
import type { AgentAction } from "./agent-action.ts";
import type { LogRow } from "../shared/log-row.ts";
import { eventRow, type StoredEvent } from "./event-row.ts";

export type AgentActionEvent = { id: number; at: string; action: AgentAction; note?: string };

function point(value: unknown): value is { x: number; y: number } {
  if (value === null || typeof value !== "object") return false;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y);
}

/** Rows are written by us, but a corrupt blob must never reach the UI. */
export function asAgentAction(value: unknown): AgentAction | null {
  if (value === null || typeof value !== "object") return null;
  const candidate = value as { type?: unknown; x?: unknown; y?: unknown; from?: unknown; to?: unknown; key?: unknown; label?: unknown };
  switch (candidate.type) {
    case "tap": return point(candidate) ? { type: "tap", x: candidate.x, y: candidate.y } : null;
    case "swipe": {
      const { from, to } = candidate;
      return point(from) && point(to) ? { type: "swipe", from, to } : null;
    }
    case "key":
      return candidate.key === "back" || candidate.key === "home" || candidate.key === "recent" || candidate.key === "other"
        ? { type: "key", key: candidate.key } : null;
    case "text": return { type: "text" };
    case "command":
      return candidate.label === "Installing app" || candidate.label === "Taking screenshot"
        ? { type: "command", label: candidate.label } : null;
    default: return null;
  }
}

function stored(meta: unknown): { action: AgentAction; note?: string } | null {
  if (typeof meta !== "string") return null;
  try {
    const parsed = JSON.parse(meta) as { action?: unknown; note?: unknown } | null;
    const action = asAgentAction(parsed?.action);
    if (!action) return null;
    return typeof parsed?.note === "string" && parsed.note ? { action, note: parsed.note } : { action };
  } catch { return null; }
}

export type Display = { width: number; height: number };
/** Actions read in one query. More than this waits for the next read. */
export const ACTION_BATCH = 50;

/** "1080x2400" from phones.display_size. Anything else is unknown. */
export function parseDisplaySize(value: unknown): Display | null {
  const match = typeof value === "string" ? /^(\d+)x(\d+)$/.exec(value) : null;
  if (!match) return null;
  const width = Number(match[1]), height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** A display from a message. Anything but two positive numbers is unknown. */
export function asDisplay(value: unknown): Display | null {
  if (value === null || typeof value !== "object") return null;
  const { width, height } = value as { width?: unknown; height?: unknown };
  return typeof width === "number" && Number.isFinite(width) && width > 0 && typeof height === "number" && Number.isFinite(height) && height > 0
    ? { width, height } : null;
}

/** An action from a message. A bad one is dropped. */
export function asAgentActionEvent(value: unknown): AgentActionEvent | null {
  if (value === null || typeof value !== "object") return null;
  const { id, at, action, note } = value as { id?: unknown; at?: unknown; action?: unknown; note?: unknown };
  const parsed = asAgentAction(action);
  if (!parsed || typeof id !== "number" || !Number.isFinite(id) || typeof at !== "string") return null;
  return typeof note === "string" && note ? { id, at, action: parsed, note } : { id, at, action: parsed };
}

/**
 * The phone's agent actions after `afterId`, and its stored display size. The caller has checked
 * the session; the user id still scopes every row. `full` means more actions may wait.
 */
export async function readPhoneActions(database: DatabaseQueries, userId: number, phoneId: string, afterId: number, replaySince?: string) {
  // Reconnects get only the newest recent batch. Live reads still deliver every action in order.
  const replay = replaySince !== undefined;
  const rows = (await database.execute({
    sql: `SELECT p.display_size, e.id, e.ts, e.meta FROM phones p
      LEFT JOIN events e ON e.user_id = p.user_id AND e.phone_id = p.id AND e.kind = 'adb'
        AND e.id > ? AND json_extract(e.meta, '$.action') IS NOT NULL${replay ? " AND e.ts >= ?" : ""}
      WHERE p.id = ? AND p.user_id = ?
      ORDER BY e.id ${replay ? "DESC" : "ASC"} LIMIT ${ACTION_BATCH}`,
    args: replay ? [afterId, replaySince, phoneId, userId] : [afterId, phoneId, userId],
  })).rows;
  const found = rows.filter(row => row.id !== null);
  if (replay) found.reverse();
  const actions = found.flatMap(row => {
    const value = stored(row.meta);
    return value ? [{ id: Number(row.id), at: String(row.ts), ...value }] : [];
  });
  const last = found.length ? Number(found[found.length - 1]!.id) : afterId;
  return { actions, last, displaySize: rows[0]?.display_size ?? null, full: found.length === ACTION_BATCH };
}

/** Log rows read in one query, the same as the Log tab holds. */
export const LOG_BATCH = 50;

/**
 * Every new event of the phone after `afterId`, as Log tab rows, newest first like `phoneEvents`.
 * `full` means more rows may wait for the next read.
 */
export async function readPhoneLog(database: DatabaseQueries, userId: number, phoneId: string, afterId: number) {
  const rows = (await database.execute({
    sql: `SELECT id, ts, kind, message, meta FROM events WHERE user_id = ? AND phone_id = ? AND id > ?
      ORDER BY id LIMIT ${LOG_BATCH}`,
    args: [userId, phoneId, afterId],
  })).rows as unknown as StoredEvent[];
  const last = rows.length ? Number(rows[rows.length - 1]!.id) : afterId;
  const log: LogRow[] = rows.map(eventRow).reverse();
  return { log, last, full: rows.length === LOG_BATCH };
}

/** Cursor seed for a new stream, so actions recorded before it started are not replayed. */
export async function latestPhoneEventId(database: DatabaseQueries, userId: number, phoneId: string): Promise<number> {
  const row = (await database.execute({
    sql: "SELECT max(id) AS id FROM events WHERE user_id = ? AND phone_id = ?",
    args: [userId, phoneId],
  })).rows[0];
  return Number(row?.id ?? 0);
}
