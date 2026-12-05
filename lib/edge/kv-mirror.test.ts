import { test } from "node:test";
import assert from "node:assert/strict";
import { kvMirrorFromEnv } from "./kv-mirror.ts";

test("no Cloudflare settings: no KV mirror, so Vercel makes no extra call", () => {
  assert.equal(kvMirrorFromEnv({}), undefined);
  assert.equal(kvMirrorFromEnv({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_KV_NAMESPACE: "n" }), undefined);
  assert.equal(kvMirrorFromEnv({ CLOUDFLARE_KV_NAMESPACE: "n", CLOUDFLARE_KV_TOKEN: "t" }), undefined);
  assert.notEqual(kvMirrorFromEnv({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_KV_NAMESPACE: "n", CLOUDFLARE_KV_TOKEN: "t" }), undefined);
});
