import type { SyncError } from "../shared/sync-error.ts";
import type { Phone } from "./phones.ts";

/** Phone states that change on their own. While a phone is in one, the page keeps its events stream open. */
export const ACTIVE_STATES: ReadonlySet<string> = new Set(["pending", "booting", "running", "stopping"]);

/**
 * A 32-bit key of what the phone page and /app show. The page renders it and the /app/events stream
 * sends it, so the client renders again only when the shown data changed. `last_activity_at` and
 * events are left out: no page shows the first, and the Log tab gets new rows from the stream.
 */
export function viewVersion(phones: readonly Phone[], syncError: SyncError | null): number {
  const shown = phones.map(({ last_activity_at: _ignored, ...phone }) => phone);
  return fnv1a(stableJson({ phones: shown, syncError: syncError ?? null }));
}

/** JSON with sorted keys and bigints as numbers. Database rows and parsed JSON may differ in key
    order or integer type, and the page and the stream must still get the same text. */
export function stableJson(value: unknown): string {
  if (typeof value === "bigint") return String(Number(value));
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const entries = Object.keys(value).sort()
    .filter(key => (value as Record<string, unknown>)[key] !== undefined)
    .map(key => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`);
  return `{${entries.join(",")}}`;
}

/** 32-bit FNV-1a: fast and small. A collision only delays one render until the next change. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
