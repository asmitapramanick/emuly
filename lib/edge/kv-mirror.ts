// The Cloudflare KV mirror. The edge Worker reads it before Turso. Why: Turso has one region, so a far
// caller would pay a long round trip on each cache miss; KV answers from the nearest edge.
//
// Only Emuly (Vercel) writes it, never the Worker. A Worker that wrote back what it read from Turso
// could put back a key that was revoked a moment before, for the whole TTL. Emuly writes after its
// own Turso read, and a revoke deletes twice (now and 2 s later), so a racing write cannot stay.
// Turso stays the source of truth: a missing record costs the Worker one Turso read, never a wrong answer.
// Records hold no key, no token and no IP: `k:<SHA-256 of the key>` and `p:<phone id>`.
import type { KeyRecord, PhoneRecord } from "./access.ts";

/** A key record lives 10 min, so a change made outside Emuly's code (a blocked user) ends soon. */
export const KEY_TTL_S = 600;
export const PHONE_TTL_S = 3600;
/** One write per record per process in this time. The record changes rarely. */
const REMEMBER_MS = 5 * 60_000;

export type KvMirror = ReturnType<typeof createKvMirror>;

export function createKvMirror({ accountId, namespaceId, token, fetcher = fetch, wait = (ms: number) => new Promise(r => setTimeout(r, ms)), now = Date.now }: {
  accountId: string; namespaceId: string; token: string; fetcher?: typeof fetch; wait?: (ms: number) => Promise<unknown>; now?: () => number;
}) {
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}`;
  const headers = { authorization: `Bearer ${token}` };
  const written = new Map<string, number>();
  async function put(name: string, value: unknown, ttl: number) {
    const at = written.get(name);
    if (at !== undefined && now() - at < REMEMBER_MS) return;
    written.set(name, now());
    if (written.size > 5_000) written.clear();
    const response = await fetcher(`${base}/values/${encodeURIComponent(name)}?expiration_ttl=${ttl}`, { method: "PUT",
      headers: { ...headers, "content-type": "text/plain" }, body: JSON.stringify(value), signal: AbortSignal.timeout(5_000) });
    await response.body?.cancel();
    if (!response.ok) written.delete(name);
  }
  async function remove(names: string[]) {
    if (!names.length) return;
    for (const name of names) written.delete(name);
    const once = async () => {
      const response = await fetcher(`${base}/bulk/delete`, { method: "POST", headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(names), signal: AbortSignal.timeout(5_000) });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`KV delete: ${response.status}`);
    };
    await once();
    // Again after 2 s: a write that read Turso before the change and lands after the first delete is gone too.
    await wait(2_000);
    for (const name of names) written.delete(name);
    await once();
  }
  return {
    rememberKey: (hash: string, record: KeyRecord) => put(`k:${hash}`, record, KEY_TTL_S),
    rememberPhone: (id: string, record: PhoneRecord) => put(`p:${id}`, record, PHONE_TTL_S),
    forgetKeys: (hashes: string[]) => remove(hashes.map(hash => `k:${hash}`)),
    forgetPhone: (id: string) => remove([`p:${id}`]),
  };
}

/** The mirror from the environment, or undefined when it is off (self-host, local dev). */
export function kvMirrorFromEnv(env: Record<string, string | undefined> = process.env): KvMirror | undefined {
  const { CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_KV_NAMESPACE: namespaceId, CLOUDFLARE_KV_TOKEN: token } = env;
  return accountId && namespaceId && token ? createKvMirror({ accountId, namespaceId, token }) : undefined;
}
