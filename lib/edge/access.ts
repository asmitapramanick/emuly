// Who may run an agent call at the edge: the key, its user and the phone. The same SQL and rules as
// lib/data/agents.ts findAgentKey and lib/phone/phone-runner.ts codespaceFor ("ready"), in one place.
import { createHash } from "node:crypto";
import { isCodespaceName } from "../../phone/runner/contracts.mjs";

export const AGENT_KEY_PATTERN = /^emuly_key_[A-Za-z0-9_-]{43}$/;

/** agent_keys.key_hash: SHA-256 of the key in base64url (lib/auth/crypto-core.ts sha256). */
export const agentKeyHash = (value: string) => createHash("sha256").update(value).digest("base64url");

/** One read: a live key of a user who is not blocked, and that user's phone when it runs with Android ready. */
export const EDGE_ACCESS_SQL = `SELECT k.id AS key_id, k.user_id AS user_id, k.expires_at AS expires_at,
  p.codespace_name AS codespace_name
  FROM agent_keys k JOIN users u ON u.id = k.user_id
  LEFT JOIN phones p ON p.user_id = k.user_id AND p.id = ? AND p.state = 'running' AND p.android_state = 'ready'
  WHERE k.key_hash = ? AND k.revoked_at IS NULL AND k.expires_at > ? AND u.blocked = 0`;

export const edgeAccessArgs = (phoneId: string, keyHash: string, now: number) => [phoneId, keyHash, new Date(now).toISOString()];

/** A KV record `k:<key hash>`. Never the key itself. */
export type KeyRecord = { keyId: number; userId: number; exp: number };
/** A KV record `p:<phone id>`. The runner checks that Android is ready, so the state is not kept. */
export type PhoneRecord = { userId: number; codespace: string };
export type EdgeAccess = { keyId: number; userId: number; codespace: string };

/** Reads the row of EDGE_ACCESS_SQL. Undefined: no key, or no ready phone. */
export function accessFromRow(row: Record<string, unknown> | undefined): { key?: KeyRecord; phone?: PhoneRecord } {
  if (!row) return {};
  const keyId = Number(row.key_id), userId = Number(row.user_id), exp = Date.parse(String(row.expires_at));
  if (!Number.isSafeInteger(keyId) || !Number.isSafeInteger(userId) || !Number.isFinite(exp)) return {};
  const key = { keyId, userId, exp };
  const codespace = row.codespace_name;
  return { key, ...(isCodespaceName(codespace) ? { phone: { userId, codespace } } : {}) };
}

/** Both records agree: the key is live and the phone belongs to its user. Else undefined (send the call to Emuly). */
export function edgeAccess(key: KeyRecord | undefined, phone: PhoneRecord | undefined, now: number): EdgeAccess | undefined {
  if (!key || !phone || key.exp <= now || phone.userId !== key.userId || !isCodespaceName(phone.codespace)) return undefined;
  return { keyId: key.keyId, userId: key.userId, codespace: phone.codespace };
}

export function parseKeyRecord(value: unknown): KeyRecord | undefined {
  const v = value as KeyRecord | null;
  return v && Number.isSafeInteger(v.keyId) && Number.isSafeInteger(v.userId) && Number.isFinite(v.exp) ? { keyId: v.keyId, userId: v.userId, exp: v.exp } : undefined;
}
export function parsePhoneRecord(value: unknown): PhoneRecord | undefined {
  const v = value as PhoneRecord | null;
  return v && Number.isSafeInteger(v.userId) && isCodespaceName(v.codespace) ? { userId: v.userId, codespace: v.codespace } : undefined;
}
