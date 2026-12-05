import "server-only";
import { waitUntil } from "@vercel/functions";
import type { Client } from "@libsql/client";
import { kvMirrorFromEnv } from "../edge/kv-mirror.ts";
import { isCodespaceName } from "../shared/codespace-name.ts";

// Keeps the edge Worker's KV mirror (lib/edge/kv-mirror.ts) in step with Turso. Off without the
// Cloudflare settings. Every call runs after the response and never fails the request.
const mirror = kvMirrorFromEnv();
function background(task: Promise<unknown> | undefined) {
  if (!task) return;
  const quiet = task.catch(() => {});
  if (process.env.VERCEL) waitUntil(quiet);
}

/** After a key check passed on Vercel. hash is agent_keys.key_hash. */
export function mirrorKey(hash: string, record: { keyId: number; userId: number; expiresAt: string }) {
  const exp = Date.parse(record.expiresAt);
  if (Number.isFinite(exp)) background(mirror?.rememberKey(hash, { keyId: record.keyId, userId: record.userId, exp }));
}

/** After an agent read of a running phone with a real codespace. */
export function mirrorPhone(userId: number, phone: { id: string; state: string; codespace_name: string } | undefined) {
  if (phone && phone.state === "running" && isCodespaceName(phone.codespace_name)) background(mirror?.rememberPhone(phone.id, { userId, codespace: phone.codespace_name }));
}

/** A phone delete. */
export function forgetPhoneMirror(id: string) { background(mirror?.forgetPhone(id)); }

/** After a revoke: drops the user's revoked keys (one key with keyId, else every revoked key). */
export async function forgetKeyMirror(database: Client, userId: number, keyId?: number) {
  if (!mirror) return;
  const rows = (await database.execute({ sql: `SELECT key_hash FROM agent_keys WHERE user_id = ? AND revoked_at IS NOT NULL${keyId === undefined ? "" : " AND id = ?"}`,
    args: keyId === undefined ? [userId] : [userId, keyId] })).rows;
  background(mirror.forgetKeys(rows.map(row => String(row.key_hash))));
}
